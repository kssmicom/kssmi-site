<?php
declare(strict_types=1);

/** Regression coverage for F-02: bounded submission write amplification. */
function vjt_budget_assert(bool $condition, string $message): void {
    if (!$condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

function vjt_budget_remove_tree(string $directory): void {
    if (!is_dir($directory)) return;
    foreach (scandir($directory) ?: [] as $name) {
        if ($name === '.' || $name === '..') continue;
        $path = $directory . DIRECTORY_SEPARATOR . $name;
        if (is_dir($path)) vjt_budget_remove_tree($path);
        else @unlink($path);
    }
    @rmdir($directory);
}

function vjt_budget_pages(int $from, int $count): array {
    $pages = [];
    for ($index = $from; $index < $from + $count; $index++) {
        $pages[] = [
            'visitor_id' => 'vjtv_budgetvisitor',
            'url' => 'https://kssmi.com/budget/' . $index,
            'title' => 'Page ' . $index,
            'visited_at' => gmdate('c'),
        ];
    }
    return $pages;
}

$testDirectory = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'kssmi-vjt-write-budget-' . bin2hex(random_bytes(6));
vjt_budget_assert(mkdir($testDirectory, 0700, true), 'create test directory');
putenv('KSSMI_VJT_DATA_DIR=' . $testDirectory);

try {
    require_once dirname(__DIR__) . '/public/api/vjt-helpers.php';
    vjt_data_init();
    $db = vjt_db();
    $visitorId = 'vjtv_budgetvisitor';
    $sessionId = 'vjts_budgetsession';
    vjt_upsert_visitor(['visitor_id' => $visitorId, 'site_language' => 'EN']);
    vjt_upsert_session(['session_id' => $sessionId, 'visitor_id' => $visitorId]);

    vjt_budget_assert(
        vjt_submission_write_cost(20) > vjt_submission_write_cost(0),
        'a 20-page snapshot does not cost more quota than an empty snapshot'
    );
    vjt_budget_assert(vjt_submission_write_cost(20) === vjt_submission_write_cost(8), 'snapshot cost is not bounded');

    $initialSnapshot = vjt_budget_pages(1, VJT_SUBMISSION_SNAPSHOT_MAX_ROWS);
    $budget = vjt_submission_write_budget($visitorId, $sessionId, $initialSnapshot);
    vjt_budget_assert(($budget['ok'] ?? false) === true, 'bounded first submission was rejected');
    vjt_budget_assert(($budget['new_pageviews'] ?? -1) === VJT_SUBMISSION_SNAPSHOT_MAX_ROWS, 'first submission row estimate is wrong');
    $db->beginTransaction();
    vjt_sync_pageview_snapshot($sessionId, $initialSnapshot);
    vjt_add_submission([
        'visitor_id' => $visitorId, 'session_id' => $sessionId,
        'event_id' => 'vjtev_budgetfirstsubmission', 'form_plugin' => 'generic', 'status' => 'attempt',
    ]);
    $db->commit();
    vjt_budget_assert((int)$db->query('SELECT COUNT(*) FROM pageviews WHERE session_id = ' . $db->quote($sessionId))->fetchColumn() === 8, 'first submission exceeded its snapshot row budget');

    // A session already near its pageview ceiling is refused before any part
    // of its snapshot or submission is stored.
    foreach (vjt_budget_pages(9, 12) as $index => $page) {
        vjt_add_pageview(array_merge($page, ['session_id' => $sessionId, 'step_order' => 9 + $index]));
    }
    $beforePages = (int)$db->query('SELECT COUNT(*) FROM pageviews WHERE session_id = ' . $db->quote($sessionId))->fetchColumn();
    $beforeSubmissions = (int)$db->query('SELECT COUNT(*) FROM submissions WHERE session_id = ' . $db->quote($sessionId))->fetchColumn();
    $db->beginTransaction();
    $overBudget = vjt_submission_write_budget($visitorId, $sessionId, vjt_budget_pages(21, 5));
    vjt_budget_assert(($overBudget['ok'] ?? true) === false && ($overBudget['reason'] ?? '') === 'session_pageview_budget', 'over-limit session was not rejected as a whole');
    $db->rollBack();
    vjt_budget_assert((int)$db->query('SELECT COUNT(*) FROM pageviews WHERE session_id = ' . $db->quote($sessionId))->fetchColumn() === $beforePages, 'rejected snapshot partially wrote pageviews');
    vjt_budget_assert((int)$db->query('SELECT COUNT(*) FROM submissions WHERE session_id = ' . $db->quote($sessionId))->fetchColumn() === $beforeSubmissions, 'rejected snapshot partially wrote a submission');

    // The SQLite trigger is the concurrency-safe backstop if another writer
    // races the preflight check.
    foreach (vjt_budget_pages(21, 4) as $index => $page) {
        vjt_add_pageview(array_merge($page, ['session_id' => $sessionId, 'step_order' => 21 + $index]));
    }
    $triggerRejected = false;
    try {
        $db->beginTransaction();
        vjt_add_pageview(array_merge(vjt_budget_pages(25, 1)[0], ['session_id' => $sessionId, 'step_order' => 25]));
        $db->commit();
    } catch (PDOException $error) {
        $triggerRejected = true;
        if ($db->inTransaction()) $db->rollBack();
    }
    vjt_budget_assert($triggerRejected, 'pageview trigger did not reject the session cap bypass');
    vjt_budget_assert((int)$db->query('SELECT COUNT(*) FROM pageviews WHERE session_id = ' . $db->quote($sessionId))->fetchColumn() === VJT_SESSION_PAGEVIEW_MAX_ROWS, 'trigger allowed rows beyond the session cap');

    $limits = vjt_submission_write_limits();
    $currentRows = (int)$db->query('SELECT (SELECT COUNT(*) FROM visitors) + (SELECT COUNT(*) FROM sessions) + (SELECT COUNT(*) FROM pageviews) + (SELECT COUNT(*) FROM submissions) + (SELECT COUNT(*) FROM contact_events) + (SELECT COUNT(*) FROM used_event_capabilities) + (SELECT COUNT(*) FROM geo_cache) + (SELECT COUNT(*) FROM geo_queue) + (SELECT COUNT(*) FROM anon_views) + (SELECT COUNT(*) FROM settings) + (SELECT COUNT(*) FROM meta)')->fetchColumn();
    $limits['sqlite_rows'] = $currentRows;
    $rowBudget = vjt_submission_write_budget($visitorId, $sessionId, [], $limits);
    vjt_budget_assert(($rowBudget['reason'] ?? '') === 'sqlite_row_budget', 'global SQLite row budget did not fail closed');
    $limits = vjt_submission_write_limits();
    $limits['main_bytes'] = PHP_INT_MAX;
    $limits['wal_bytes'] = 0;
    $limits['write_bytes'] = 1;
    $byteBudget = vjt_submission_write_budget($visitorId, $sessionId, [], $limits);
    vjt_budget_assert(($byteBudget['reason'] ?? '') === 'sqlite_byte_budget', 'global SQLite/WAL byte budget did not fail closed');

    $endpoint = file_get_contents(dirname(__DIR__) . '/public/api/track-submission.php');
    vjt_budget_assert(is_string($endpoint), 'read track-submission source');
    vjt_budget_assert(
        strpos($endpoint, 'checkRateLimitCost(\'track-sub-write\'') !== false
            && strpos($endpoint, 'vjt_submission_write_budget(') !== false
            && strpos($endpoint, 'vjt_log_submission_budget_rejection(') !== false,
        'endpoint does not wire the cost, capacity, and monitoring budgets'
    );
    vjt_budget_assert(
        strpos($endpoint, 'vjt_submission_write_budget(') < strpos($endpoint, 'vjt_upsert_visitor(['),
        'endpoint checks capacity after starting durable writes'
    );

    // Real HTTP regression for track-pageview.php when a session reaches 24 rows:
    // new pageviews return 200 skipped=session_budget without consuming the capability,
    // while heartbeat updates on existing pageviews continue to succeed.
    $httpRoot = $testDirectory . DIRECTORY_SEPARATOR . 'http';
    vjt_budget_assert(mkdir($httpRoot . '/public/api', 0700, true), 'create http public dir');
    vjt_budget_assert(mkdir($httpRoot . '/private', 0700, true), 'create http private dir');
    $repoRoot = dirname(__DIR__);
    foreach (['vjt-capability.php', 'track-pageview.php', 'vjt-helpers.php'] as $file) {
        vjt_budget_assert(copy($repoRoot . '/public/api/' . $file, $httpRoot . '/public/api/' . $file), "copy {$file}");
    }
    foreach (glob($repoRoot . '/private/*.php') ?: [] as $file) {
        vjt_budget_assert(copy($file, $httpRoot . '/private/' . basename($file)), 'copy private php');
    }
    vjt_budget_assert(copy($repoRoot . '/private/cloudflare-ip-ranges.json', $httpRoot . '/private/cloudflare-ip-ranges.json'), 'copy cf ranges');

    $httpRequest = static function (int $port, string $path, array $data, string $cookie = ''): array {
        $body = json_encode($data, JSON_THROW_ON_ERROR);
        $socket = fsockopen('127.0.0.1', $port, $errno, $error, 5);
        vjt_budget_assert($socket !== false, 'connect local php server');
        stream_set_timeout($socket, 15);
        fwrite($socket, implode("\r\n", [
            'POST ' . $path . ' HTTP/1.0',
            'Host: localhost:' . $port,
            'Origin: http://localhost:4321',
            'Referer: http://localhost:4321/',
            'Sec-Fetch-Site: same-origin',
            'Sec-Fetch-Mode: cors',
            'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
            'Content-Type: application/json',
            'Cookie: ' . $cookie,
            'Content-Length: ' . strlen($body),
            'Connection: close',
        ]) . "\r\n\r\n" . $body);
        $raw = (string)stream_get_contents($socket);
        fclose($socket);
        [$head, $content] = array_pad(explode("\r\n\r\n", $raw, 2), 2, '');
        preg_match('#^HTTP/\S+ (\d+)#', $head, $statusMatch);
        preg_match_all('/^Set-Cookie: ([^;\r\n]+)/mi', $head, $cookieMatches);
        return [
            'status' => (int)($statusMatch[1] ?? 0),
            'json' => json_decode($content, true),
            'cookies' => $cookieMatches[1],
        ];
    };

    $listener = stream_socket_server('tcp://127.0.0.1:0', $errno, $error);
    vjt_budget_assert($listener !== false, 'allocate loopback port');
    $addr = stream_socket_get_name($listener, false);
    fclose($listener);
    $port = (int)substr((string)$addr, strrpos((string)$addr, ':') + 1);
    $httpEnv = getenv();
    if (!is_array($httpEnv)) $httpEnv = [];
    $httpEnv['KSSMI_VJT_DATA_DIR'] = $httpRoot . '/vjt';
    $httpEnv['KSSMI_VJT_EVENT_AUTH_SECRET'] = str_repeat('b', 64);
    $pipes = [];
    $server = proc_open(
        [PHP_BINARY, '-S', '127.0.0.1:' . $port, '-t', $httpRoot . '/public'],
        [0 => ['pipe', 'r'], 1 => ['file', $httpRoot . '/server.log', 'a'], 2 => ['file', $httpRoot . '/server.log', 'a']],
        $pipes,
        $httpRoot,
        $httpEnv
    );
    vjt_budget_assert(is_resource($server), 'start local php server');
    try {
        $deadline = microtime(true) + 10;
        do {
            $probe = @fsockopen('127.0.0.1', $port, $errno, $error, 0.2);
            if ($probe) { fclose($probe); break; }
            usleep(100000);
        } while (microtime(true) < $deadline);

        $cycle = str_repeat('C', 22);
        $issued = $httpRequest($port, '/api/vjt-capability.php', ['mode' => 'analytics', 'analytics' => true, 'consent_cycle' => $cycle]);
        vjt_budget_assert($issued['status'] === 200 && count($issued['cookies']) >= 1, 'issue analytics identity and capabilities');
        $cookie = $issued['cookies'][0];
        $httpVisitor = (string)$issued['json']['visitor_id'];
        $httpSession = (string)$issued['json']['session_id'];
        $pvTokens = $issued['json']['capabilities']['pageview'];

        // Seed up to VJT_SESSION_PAGEVIEW_MAX_ROWS using direct DB writes on httpRoot's SQLite.
        $httpDbFile = glob($httpRoot . '/vjt/*.sqlite') ?: [];
        vjt_budget_assert(count($httpDbFile) === 1, 'http vjt sqlite created');
        $httpDb = new PDO('sqlite:' . $httpDbFile[0]);
        $httpDb->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $httpDb->prepare('INSERT INTO visitors(visitor_id, site_language) VALUES (?, ?)')->execute([$httpVisitor, 'EN']);
        $httpDb->prepare('INSERT INTO sessions(session_id, visitor_id) VALUES (?, ?)')->execute([$httpSession, $httpVisitor]);
        $seedIns = $httpDb->prepare('INSERT INTO pageviews(session_id, visitor_id, url, visited_at, step_order) VALUES (?, ?, ?, ?, ?)');
        for ($i = 1; $i <= VJT_SESSION_PAGEVIEW_MAX_ROWS; $i++) {
            $seedIns->execute([$httpSession, $httpVisitor, 'https://kssmi.com/product/' . $i . '/', gmdate('Y-m-d H:i:s'), $i]);
        }

        // Page 25 must NOT return 500; it must cleanly skip and preserve capability token.
        $over = $httpRequest($port, '/api/track-pageview.php', [
            'visitor_id' => $httpVisitor,
            'session_id' => $httpSession,
            'url' => 'https://kssmi.com/product/25/',
            'step_order' => 25,
            'capability_token' => $pvTokens[0],
        ], $cookie);
        vjt_budget_assert(
            $over['status'] === 200 && ($over['json']['success'] ?? false) === true && ($over['json']['skipped'] ?? '') === 'session_budget',
            '25th pageview returns 200 skipped=session_budget instead of 500'
        );
        vjt_budget_assert(
            (int)$httpDb->query('SELECT COUNT(*) FROM pageviews WHERE session_id = ' . $httpDb->quote($httpSession))->fetchColumn() === VJT_SESSION_PAGEVIEW_MAX_ROWS,
            '25th pageview does not exceed session cap'
        );

        // Heartbeat for an existing page (step 1) must still succeed using the unconsumed token.
        $hb = $httpRequest($port, '/api/track-pageview.php', [
            'visitor_id' => $httpVisitor,
            'session_id' => $httpSession,
            'url' => 'https://kssmi.com/product/1/',
            'event_type' => 'heartbeat',
            'heartbeat_count' => 1,
            'active_duration_seconds' => 15,
            'duration_seconds' => 30,
            'step_order' => 1,
            'capability_token' => $pvTokens[0],
        ], $cookie);
        vjt_budget_assert(
            $hb['status'] === 200 && ($hb['json']['success'] ?? false) === true && empty($hb['json']['skipped']),
            'heartbeat on existing pageview succeeds and reuses unconsumed token'
        );
    } finally {
        proc_terminate($server);
        proc_close($server);
    }

    fwrite(STDOUT, "VJT write-budget tests passed.\n");
} finally {
    vjt_budget_remove_tree($testDirectory);
}
