<?php
declare(strict_types=1);

/*
 * Standalone short-links API for /short-links (public/short-links.php).
 * Functionally identical to the visitor-journey short-link endpoints but
 * authenticated against the tool's own session (short_links_tool_auth), so
 * colleagues never need — and never receive — the VJT dashboard login. Uses
 * the same short-link store.
 */

require_once dirname(__DIR__, 2) . '/private/short-links-tool.php';
kssmi_admin_require_trusted_proxy();
kssmi_short_links_session();
require_once dirname(__DIR__, 2) . '/private/rate-limit.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, private', true);
header('X-Robots-Tag: noindex, nofollow');

const SL_TOOL_CSRF_KEY = 'short_links_tool_csrf';

$principal = kssmi_short_links_session_principal();
if ($principal === null) {
    http_response_code(401);
    echo '{"error":"Authentication required."}';
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    echo '{"error":"POST required."}';
    exit;
}

$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$fetchSite = strtolower((string)($_SERVER['HTTP_SEC_FETCH_SITE'] ?? ''));
if (
    !in_array($origin, ['https://kssmi.com', 'https://www.kssmi.com'], true) ||
    !in_array($fetchSite, ['same-origin', 'same-site'], true)
) {
    http_response_code(403);
    echo '{"error":"Invalid origin."}';
    exit;
}

$contentType = strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
$contentLength = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentType !== 'application/json' || $contentLength < 1 || $contentLength > 12288) {
    http_response_code(415);
    echo '{"error":"JSON request body required."}';
    exit;
}

$input = json_decode((string)file_get_contents('php://input'), true, 16);
if (!is_array($input)) {
    http_response_code(400);
    echo '{"error":"Invalid JSON body."}';
    exit;
}
if (!kssmi_admin_csrf_valid($input['csrf_token'] ?? null, SL_TOOL_CSRF_KEY)) {
    http_response_code(403);
    echo '{"error":"Security check failed."}';
    exit;
}
if (!checkRateLimit('short-links-tool', 200, 300)) {
    http_response_code(429);
    echo '{"error":"Too many requests."}';
    exit;
}

function short_link_api_id($value): int {
    if (is_int($value) && $value > 0) return $value;
    if (is_string($value) && preg_match('/^[1-9][0-9]*$/D', $value)) return (int)$value;
    throw new InvalidArgumentException('A valid short-link ID is required.');
}

try {
    $action = $input['action'] ?? '';
    // Attribute writes to the signed-in colleague's email.
    $admin = $principal['email'];
    $isToolAdmin = $principal['admin'];
    if (in_array($action, ['account-list', 'account-create', 'account-role', 'account-delete'], true) && !$isToolAdmin) {
        http_response_code(403);
        echo '{"error":"Short-links administrator access is required."}';
        exit;
    }
    if ($action === 'account-list') {
        $accounts = [];
        foreach (kssmi_short_links_users() as $email => $entry) {
            $accounts[] = ['email' => $email, 'admin' => ($entry['admin'] ?? false) === true];
        }
        usort($accounts, static fn(array $a, array $b): int => $a['email'] <=> $b['email']);
        echo json_encode(['accounts' => $accounts], JSON_THROW_ON_ERROR);
        exit;
    }
    if ($action === 'account-create') {
        $email = kssmi_short_links_account_email((string)($input['email'] ?? ''));
        $password = (string)($input['password'] ?? '');
        $makeAdmin = ($input['admin'] ?? false) === true;
        if (strlen($password) < 10 || strlen($password) > 128) {
            throw new InvalidArgumentException('Initial password must be 10-128 characters.');
        }
        kssmi_short_links_mutate_users(static function (array &$users) use ($email, $password, $makeAdmin): void {
            if (isset($users[$email])) throw new InvalidArgumentException('That account already exists.');
            $users[$email] = ['hash' => password_hash($password, PASSWORD_DEFAULT), 'admin' => $makeAdmin];
        });
        echo '{"ok":true}';
        exit;
    }
    if ($action === 'account-role') {
        $email = kssmi_short_links_account_email((string)($input['email'] ?? ''));
        $makeAdmin = ($input['admin'] ?? false) === true;
        kssmi_short_links_mutate_users(static function (array &$users) use ($email, $makeAdmin, $admin): void {
            if (!isset($users[$email])) throw new InvalidArgumentException('Account not found.');
            if ($email === $admin && !$makeAdmin) throw new InvalidArgumentException('You cannot remove your own administrator role.');
            if (!$makeAdmin && ($users[$email]['admin'] ?? false) === true && kssmi_short_links_admin_count($users) <= 1) {
                throw new InvalidArgumentException('Keep at least one short-links administrator.');
            }
            $users[$email]['admin'] = $makeAdmin;
        });
        echo '{"ok":true}';
        exit;
    }
    if ($action === 'account-delete') {
        $email = kssmi_short_links_account_email((string)($input['email'] ?? ''));
        kssmi_short_links_mutate_users(static function (array &$users) use ($email, $admin): void {
            if (!isset($users[$email])) throw new InvalidArgumentException('Account not found.');
            if ($email === $admin) throw new InvalidArgumentException('You cannot delete your own account.');
            if (($users[$email]['admin'] ?? false) === true && kssmi_short_links_admin_count($users) <= 1) {
                throw new InvalidArgumentException('Keep at least one short-links administrator.');
            }
            unset($users[$email]);
        });
        echo '{"ok":true}';
        exit;
    }
    // Regular accounts may only modify links they created.
    if (!$isToolAdmin && in_array($action, ['status', 'permanent-delete'], true)) {
        $owned = short_link_get(short_link_api_id($input['id'] ?? null));
        if (!$owned || !hash_equals((string)$owned['created_by'], $admin)) {
            http_response_code(403);
            echo '{"error":"You can only modify your own short links."}';
            exit;
        }
    }
    if ($action === 'change-password') {
        $current = (string)($input['current_password'] ?? '');
        $new = (string)($input['new_password'] ?? '');
        $users = kssmi_short_links_users();
        $entry = $users[$admin] ?? null;
        if (!$entry || !password_verify($current, $entry['hash'])) {
            throw new InvalidArgumentException('Current password is incorrect.');
        }
        if (strlen($new) < 10 || strlen($new) > 128) {
            throw new InvalidArgumentException('New password must be 10-128 characters.');
        }
        $newHash = password_hash($new, PASSWORD_DEFAULT);
        kssmi_short_links_update_user_password($admin, $newHash);
        // The new bcrypt hash invalidates every existing session fingerprint
        // and device cookie, including this browser's. Require a fresh
        // sign-in immediately, but keep this browser a known device.
        kssmi_short_links_session_revoke();
        kssmi_short_links_issue_device_cookie($admin, $newHash);
        echo '{"ok":true}';
        exit;
    }
    if ($action === 'destination') {
        if (!is_string($input['target_url'] ?? null)) {
            throw new InvalidArgumentException('Target URL is invalid.');
        }
        $result = short_link_destination_create($input['target_url'], $admin, $isToolAdmin);
        if (!$result['created']) http_response_code(409);
        echo json_encode($result, JSON_THROW_ON_ERROR);
        exit;
    }
    if ($action === 'distribution') {
        $link = short_link_create_distribution(short_link_api_id($input['destination_id'] ?? null), $input, $admin);
        echo json_encode(['link' => $link], JSON_THROW_ON_ERROR);
        exit;
    }
    if ($action === 'status') {
        if (!is_string($input['status'] ?? null)) {
            throw new InvalidArgumentException('Invalid status.');
        }
        short_link_set_status(short_link_api_id($input['id'] ?? null), $input['status'], $admin, $isToolAdmin);
        echo '{"ok":true}';
        exit;
    }
    if ($action === 'permanent-delete') {
        if (!is_string($input['confirmation'] ?? null)) {
            throw new InvalidArgumentException('Invalid deletion confirmation.');
        }
        short_link_permanently_delete(
            short_link_api_id($input['id'] ?? null),
            $input['confirmation'],
            $admin, $isToolAdmin
        );
        echo '{"ok":true}';
        exit;
    }
    http_response_code(400);
    echo '{"error":"Unknown action."}';
} catch (InvalidArgumentException $error) {
    http_response_code(422);
    echo json_encode(['error' => $error->getMessage()]);
} catch (RuntimeException $error) {
    error_log('KSSMI short-link tool failure: ' . $error->getMessage());
    http_response_code(500);
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable $error) {
    error_log('KSSMI short-link tool failure: ' . $error->getMessage());
    http_response_code(500);
    echo '{"error":"Unable to process short-link request."}';
}
