<?php
declare(strict_types=1);

/**
 * Regression test for anonymous page-view route validation.
 * Run: php scripts/test-anon-page-path.php
 */
function kssmi_anon_path_assert(bool $condition, string $message): void {
    if (!$condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

function kssmi_anon_path_remove_tree(string $directory): void {
    if (!is_dir($directory)) return;
    foreach (scandir($directory) ?: [] as $name) {
        if ($name === '.' || $name === '..') continue;
        $path = $directory . DIRECTORY_SEPARATOR . $name;
        if (is_dir($path)) kssmi_anon_path_remove_tree($path);
        else @unlink($path);
    }
    @rmdir($directory);
}

$testDirectory = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'kssmi-anon-path-' . bin2hex(random_bytes(6));
kssmi_anon_path_assert(mkdir($testDirectory, 0700, true), 'create test directory');

try {
    require_once dirname(__DIR__) . '/public/api/vjt-helpers.php';
    $publicRoot = $testDirectory . DIRECTORY_SEPARATOR . 'public';
    kssmi_anon_path_assert(mkdir($publicRoot . DIRECTORY_SEPARATOR . 'product' . DIRECTORY_SEPARATOR . 'valid', 0700, true), 'create nested page fixture');
    kssmi_anon_path_assert(file_put_contents($publicRoot . DIRECTORY_SEPARATOR . 'index.html', '<!doctype html>') !== false, 'write root page fixture');
    kssmi_anon_path_assert(file_put_contents($publicRoot . DIRECTORY_SEPARATOR . 'product' . DIRECTORY_SEPARATOR . 'valid' . DIRECTORY_SEPARATOR . 'index.html', '<!doctype html>') !== false, 'write nested page fixture');

    kssmi_anon_path_assert(vjt_public_anon_page_path('/', $publicRoot) === '/', 'root generated page is countable');
    kssmi_anon_path_assert(vjt_public_anon_page_path('/product/valid', $publicRoot) === '/product/valid/', 'clean URL without trailing slash canonicalizes');
    kssmi_anon_path_assert(vjt_public_anon_page_path('/product/valid/', $publicRoot) === '/product/valid/', 'clean URL with trailing slash is countable');
    kssmi_anon_path_assert(vjt_public_anon_page_path('/not-a-page/', $publicRoot) === '', 'nonexistent path is rejected before counting');
    kssmi_anon_path_assert(vjt_public_anon_page_path('/product/%76alid/', $publicRoot) === '', 'encoded path alias is rejected before counting');
    kssmi_anon_path_assert(vjt_public_anon_page_path('/product/valid/../other/', $publicRoot) === '', 'path traversal is rejected before filesystem resolution');

    $_SERVER['REMOTE_ADDR'] = '127.0.0.1';
    $_SERVER['HTTP_HOST'] = 'localhost:4325';
    kssmi_anon_path_assert(vjt_public_anon_page_path('/dev-route') === '/dev-route/', 'local development route remains countable');
    $_SERVER['REMOTE_ADDR'] = '203.0.113.1';
    kssmi_anon_path_assert(vjt_public_anon_page_path('/dev-route') === '', 'nonlocal request cannot use the development fallback');

    // Verify track-anon-view.php handles normal requests cleanly (204) and degrades
    // gracefully (204, never 500) even when SQLite is unwritable/contended.
    $httpRoot = $testDirectory . DIRECTORY_SEPARATOR . 'anon-http';
    kssmi_anon_path_assert(mkdir($httpRoot . '/public/api', 0700, true), 'create anon http dir');
    kssmi_anon_path_assert(mkdir($httpRoot . '/private', 0700, true), 'create anon private dir');
    kssmi_anon_path_assert(mkdir($httpRoot . '/public/product/valid', 0700, true), 'create anon page dir');
    kssmi_anon_path_assert(file_put_contents($httpRoot . '/public/product/valid/index.html', '<!doctype html>') !== false, 'write anon page fixture');
    $repoRoot = dirname(__DIR__);
    foreach (['track-anon-view.php', 'vjt-helpers.php'] as $file) {
        kssmi_anon_path_assert(copy($repoRoot . '/public/api/' . $file, $httpRoot . '/public/api/' . $file), "copy {$file}");
    }
    foreach (glob($repoRoot . '/private/*.php') ?: [] as $file) {
        kssmi_anon_path_assert(copy($file, $httpRoot . '/private/' . basename($file)), 'copy private php');
    }
    kssmi_anon_path_assert(copy($repoRoot . '/private/cloudflare-ip-ranges.json', $httpRoot . '/private/cloudflare-ip-ranges.json'), 'copy cf ranges');

    $anonPost = static function (int $port, array $data): int {
        $body = json_encode($data, JSON_THROW_ON_ERROR);
        $socket = fsockopen('127.0.0.1', $port, $errno, $error, 5);
        kssmi_anon_path_assert($socket !== false, 'connect anon php server');
        stream_set_timeout($socket, 15);
        fwrite($socket, implode("\r\n", [
            'POST /api/track-anon-view.php HTTP/1.0',
            'Host: localhost:' . $port,
            'Origin: http://localhost:4321',
            'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
            'Content-Type: application/json',
            'Content-Length: ' . strlen($body),
            'Connection: close',
        ]) . "\r\n\r\n" . $body);
        $raw = (string)stream_get_contents($socket);
        fclose($socket);
        preg_match('#^HTTP/\S+ (\d+)#', $raw, $m);
        return (int)($m[1] ?? 0);
    };

    $listener = stream_socket_server('tcp://127.0.0.1:0', $errno, $error);
    kssmi_anon_path_assert($listener !== false, 'allocate anon loopback port');
    $addr = stream_socket_get_name($listener, false);
    fclose($listener);
    $port = (int)substr((string)$addr, strrpos((string)$addr, ':') + 1);
    $httpEnv = getenv();
    if (!is_array($httpEnv)) $httpEnv = [];
    $httpEnv['KSSMI_VJT_DATA_DIR'] = $httpRoot . '/vjt';
    $pipes = [];
    $server = proc_open(
        [PHP_BINARY, '-S', '127.0.0.1:' . $port, '-t', $httpRoot . '/public'],
        [0 => ['pipe', 'r'], 1 => ['file', $httpRoot . '/server.log', 'a'], 2 => ['file', $httpRoot . '/server.log', 'a']],
        $pipes,
        $httpRoot,
        $httpEnv
    );
    kssmi_anon_path_assert(is_resource($server), 'start anon php server');
    try {
        $deadline = microtime(true) + 10;
        do {
            $probe = @fsockopen('127.0.0.1', $port, $errno, $error, 0.2);
            if ($probe) { fclose($probe); break; }
            usleep(100000);
        } while (microtime(true) < $deadline);

        kssmi_anon_path_assert($anonPost($port, ['url' => '/product/valid/']) === 204, 'first anon view returns 204');
        kssmi_anon_path_assert($anonPost($port, ['url' => '/product/valid/']) === 204, 'repeat anon view returns 204 without DDL lock error');

        $sqliteFiles = glob($httpRoot . '/vjt/*.sqlite') ?: [];
        kssmi_anon_path_assert(count($sqliteFiles) === 1, 'anon sqlite created');
        $dbCheck = new PDO('sqlite:' . $sqliteFiles[0]);
        kssmi_anon_path_assert((int)$dbCheck->query('SELECT SUM(views) FROM anon_views')->fetchColumn() === 2, 'anon_views counted both views');
        $dbCheck = null;

        // Force a SQLite write failure (read-only DB for non-root) and ensure no 500 Fatal Error escapes.
        if (!function_exists('posix_geteuid') || posix_geteuid() !== 0) {
            foreach (glob($httpRoot . '/vjt/vjt.sqlite*') ?: [] as $dbPart) {
                @chmod($dbPart, 0444);
            }
            @chmod($httpRoot . '/vjt', 0555);
            $degradedStatus = $anonPost($port, ['url' => '/product/valid/']);
            @chmod($httpRoot . '/vjt', 0700);
            foreach (glob($httpRoot . '/vjt/vjt.sqlite*') ?: [] as $dbPart) {
                @chmod($dbPart, 0600);
            }
            kssmi_anon_path_assert($degradedStatus === 204, 'unwritable SQLite degrades cleanly to 204 instead of 500');
        }
    } finally {
        proc_terminate($server);
        proc_close($server);
    }

    fwrite(STDOUT, "Anonymous page-path test passed.\n");
} finally {
    kssmi_anon_path_remove_tree($testDirectory);
}
