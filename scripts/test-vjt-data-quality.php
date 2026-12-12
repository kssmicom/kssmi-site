<?php
declare(strict_types=1);

/**
 * VJT data-quality runtime tests (优化-001 阶段 1).
 *
 * Verifies time normalization (ISO ingest stores UTC, admin displays Beijing,
 * visitor display uses IANA timezone, admin date filter converts to UTC), IP
 * exclusion rules (single IPv4, IPv4 CIDR, single IPv6), geo resolution
 * behavior (uncached IPs are queued off-path, cached IPs return directly,
 * documented IPv4-only CIDR matching), and source attribution snapshots.
 *
 * Note: Cloudflare header trust is intentionally NOT tested here — that is
 * 阶段 4 (可信代理) work; vjt_resolve_geo() currently does not trust CF headers.
 *
 * Run: php scripts/test-vjt-data-quality.php
 */

function kssmi_quality_assert(bool $condition, string $message): void {
    if (!$condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

function kssmi_quality_remove_tree(string $directory): void {
    if (!is_dir($directory)) return;
    foreach (scandir($directory) ?: [] as $name) {
        if ($name === '.' || $name === '..') continue;
        $path = $directory . DIRECTORY_SEPARATOR . $name;
        if (is_dir($path)) kssmi_quality_remove_tree($path);
        else @unlink($path);
    }
    @rmdir($directory);
}

$testDirectory = sys_get_temp_dir() . DIRECTORY_SEPARATOR .
    'kssmi-vjt-quality-' . bin2hex(random_bytes(6));
kssmi_quality_assert(mkdir($testDirectory, 0700, true), 'create test directory');
putenv('KSSMI_VJT_DATA_DIR=' . $testDirectory);

try {
    require_once dirname(__DIR__) . '/public/api/vjt-helpers.php';
    vjt_data_init();
    $db = vjt_db();

    // Exercise the dashboard against the real schema, without affecting later fixtures.
    $now = new DateTimeImmutable('2026-03-31T10:30:00+08:00');
    $empty = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert($empty['conversionRate'] == 0 && $empty['avgDuration'] === null, 'empty overview');
    $db->beginTransaction();
    $db->exec("INSERT INTO visitors(visitor_id, device_type, last_seen_at) VALUES
        ('a','desktop','2026-03-01 15:59:59'), ('b','mobile','2026-03-31 02:00:00'),
        ('c','tablet','2026-03-20 00:00:00'), ('old','desktop','2025-03-01 00:00:00')");
    $db->exec("INSERT INTO sessions(session_id,visitor_id,started_at,last_seen_at,referrer,utm_medium,landing_url) VALUES
        ('aa','a','2026-03-01 15:59:59','2026-03-01 15:59:59','','','/'),
        ('bb','b','2026-03-10 00:00:00','2026-03-10 00:00:00','https://chatgpt.com/','','/quote/'),
        ('bb2','b','2026-03-15 00:00:00','2026-03-15 00:00:00','https://chatgpt.com/','','/quote/'),
        ('cc','c','2026-03-01 15:55:00','2026-03-01 16:00:00','https://chatgpt.com/','cpc','/'),
        ('old','old','2025-03-01 00:00:00','2025-03-01 00:00:00','','','/')");
    $db->exec("INSERT INTO pageviews(session_id,visitor_id,visited_at,duration_seconds,active_duration_seconds) VALUES
        ('bb','b','2026-03-10 00:00:00',100,0), ('bb','b','2026-03-10 00:01:40',20,10),
        ('bb','b','2026-03-10 00:02:00',0,0)");
    $add = $db->prepare("INSERT INTO contact_events(event_id,channel,event_type,occurred_at,status,
        vjt_visitor_id,vjt_session_id,retention_class,server_verified)
        VALUES (?, 'inquiry','submission_success',?,'success',?,?,'customer_inquiry',1)");
    $add->execute(['before','2026-03-01 15:59:59','a','aa']);
    $add->execute(['start','2026-03-01 16:00:00','a','aa']);
    $add->execute(['first','2026-03-10 15:59:59','b','bb']);
    $add->execute(['repeat','2026-03-10 16:00:00','b','bb']);
    $add->execute(['repeat2','2026-03-10 16:01:00','b','bb']);
    $add->execute(['unlinked','2026-03-31 02:30:00','','']);
    $add->execute(['future','2026-03-31 02:30:01','','']);
    $day = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert(count($day['trend']) === 30 && array_key_first($day['trend']) === '2026-03-02', '30 Beijing dates');
    kssmi_quality_assert($day['totalCore'] === 5 && array_sum($day['coreTrend']) === 5, 'inclusive endpoints, future excluded');
    kssmi_quality_assert($day['trend']['2026-03-10'] === 1 && $day['trend']['2026-03-11'] === 1
        && $day['coreTrend']['2026-03-11'] === 2 && $day['totalLeads'] === 2, 'daily and period deduplication');
    kssmi_quality_assert($day['totalVisitors'] === 3 && $day['totalSessions'] === 4
        && $day['conversionRate'] === 66.7 && array_sum($day['deviceCounts']) === 3, 'same visitor cohort');
    kssmi_quality_assert($day['avgDuration'] == 5, 'measured zero is not elapsed time');
    kssmi_quality_assert($day['sourceCounts']['ads'] === 1 && $day['sourceCounts']['ai'] === 2
        && $day['sourceLeadCounts']['direct'] === 1 && $day['sourceCounts']['direct'] === 1
        && $day['topReferrerStats']['Direct']['leads'] === 1, 'cross-boundary source and paid precedence');
    $ai = $day['aiReferrals'][0];
    kssmi_quality_assert($ai['platform'] === 'chatgpt' && $ai['sessions'] === 2 && $ai['visitors'] === 1
        && $ai['leads'] === 1 && $ai['pages'] === 1 && $ai['conversion_rate'] == 100, 'AI platform deduplication');

    // Exact former 200% case: two inquirers, only one session started in range.
    $db->exec('SAVEPOINT boundary_rate');
    $db->exec("DELETE FROM sessions WHERE session_id IN ('cc','bb2')");
    $db->exec("DELETE FROM visitors WHERE visitor_id='c'");
    $boundary = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert($boundary['totalVisitors'] === 2 && $boundary['totalSessions'] === 2
        && $boundary['totalLeads'] === 2 && $boundary['conversionRate'] == 100, 'cross-period converters are active visitors');
    $db->exec('ROLLBACK TO boundary_rate');
    $db->exec('RELEASE boundary_rate');

    $add->execute(['month_before','2025-03-31 15:59:59','','']);
    $add->execute(['month_start','2025-03-31 16:00:00','','']);
    $add->execute(['dec','2025-12-31 15:59:59','','']);
    $add->execute(['jan','2025-12-31 16:00:00','','']);
    $month = vjt_get_overview(null, 'months', $now);
    kssmi_quality_assert(count($month['trend']) === 12 && array_key_first($month['trend']) === '2025-04'
        && isset($month['trend']['2026-02']) && $month['coreTrend']['2025-04'] === 1
        && $month['totalCore'] === 9 && array_sum($month['coreTrend']) === 9, 'month-end calendar window');
    $add->execute(['year_before','2021-12-31 15:59:59','','']);
    $add->execute(['year_start','2021-12-31 16:00:00','','']);
    $year = vjt_get_overview(null, 'years', $now);
    kssmi_quality_assert(array_keys($year['trend']) === range(2022, 2026) && $year['coreTrend'][2022] === 1
        && $year['coreTrend'][2025] === 3 && $year['coreTrend'][2026] === 7
        && array_sum($year['coreTrend']) === $year['totalCore'], 'five calendar years including the current year');
    $ids = $db->query("SELECT id FROM contact_events WHERE vjt_visitor_id='b'")->fetchAll(PDO::FETCH_COLUMN);
    vjt_delete_contact_events($ids);
    $after = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert($after['totalLeads'] === 1 && $after['totalCore'] === 2 && $after['conversionRate'] === 33.3
        && $after['aiReferrals'][0]['leads'] === 0, 'manual deletion updates Overview and AI');
    $db->rollBack();

    // ── Time normalization ──
    kssmi_quality_assert(vjt_to_beijing('2026-07-30T02:15:00.000Z') === '2026-07-30 02:15:00', 'ISO ingest stores UTC');
    kssmi_quality_assert(vjt_format_for_admin('2026-07-30 02:15:00') === '2026-07-30 10:15:00', 'admin display uses Beijing time');
    kssmi_quality_assert(vjt_format_for_visitor('2026-07-30 02:15:00', 'America/New_York') === '2026-07-29 22:15:00', 'visitor display uses IANA timezone');
    kssmi_quality_assert(vjt_admin_date_to_utc('2026-07-30') === '2026-07-29 16:00:00', 'admin date lower boundary converts to UTC');

    // ── IP exclusion rules ──
    vjt_save_settings([
        'enable_geo' => true,
        'excluded_ips' => "203.0.113.10\n198.51.100.0/24\n2001:db8::5",
    ]);
    kssmi_quality_assert(vjt_ip_is_excluded('203.0.113.10'), 'single IPv4 exclusion');
    kssmi_quality_assert(vjt_ip_is_excluded('198.51.100.42'), 'IPv4 CIDR exclusion');
    kssmi_quality_assert(!vjt_ip_is_excluded('198.51.101.42'), 'IPv4 outside CIDR');
    kssmi_quality_assert(vjt_ip_is_excluded('2001:db8::5'), 'single IPv6 exclusion');
    kssmi_quality_assert(!vjt_ip_is_excluded('2001:db8::6'), 'IPv6 outside the explicit list');

    // ── Geo resolution: uncached → queued off-path; cached → direct return ──
    $uncached = vjt_resolve_geo('8.8.8.8');
    kssmi_quality_assert($uncached['country'] === '', 'uncached IP returns empty geo');
    $queued = (int)$db->query("SELECT COUNT(*) FROM geo_queue WHERE ip='8.8.8.8'")->fetchColumn();
    kssmi_quality_assert($queued === 1, 'uncached IP is queued for off-path lookup');
    $db->exec("INSERT OR REPLACE INTO geo_cache (ip, country, city, region, cached_at)
        VALUES ('8.8.8.8', 'US', 'Mountain View', 'California', '2026-01-01 00:00:00')");
    $cached = vjt_resolve_geo('8.8.8.8');
    kssmi_quality_assert($cached['country'] === 'US', 'cached geo is returned directly');
    kssmi_quality_assert($cached['city'] === 'Mountain View', 'cached city is returned');
    $queuedAfter = (int)$db->query("SELECT COUNT(*) FROM geo_queue WHERE ip='8.8.8.8'")->fetchColumn();
    kssmi_quality_assert($queuedAfter === 1, 'cached IP is not re-queued');

    // Upgrade a v7 queue with outstanding work. Never replay old data migrations.
    $db->exec("DROP TABLE geo_queue");
    $db->exec("CREATE TABLE geo_queue (ip TEXT PRIMARY KEY, queued_at TEXT DEFAULT '')");
    $db->exec("INSERT INTO geo_queue VALUES ('1.1.1.1', datetime('now', '-3 days'))");
    vjt_meta_set('schema_version', 7);
    vjt_run_schema_migrations();
    vjt_meta_set('last_cleanup', 0);
    vjt_auto_cleanup();
    kssmi_quality_assert((int)$db->query('SELECT count(*) FROM geo_queue')->fetchColumn() === 1, 'keep unprocessed three-day-old work');

    $db->exec("INSERT INTO visitors (visitor_id,first_ip,country,first_seen_at,last_seen_at) VALUES
        ('geo1','1.1.1.1',NULL,datetime('now'),datetime('now')),
        ('geo2','1.1.1.1','',datetime('now'),datetime('now')),
        ('geo3','1.1.1.1','de',datetime('now'),datetime('now')),
        ('geo4','9.9.9.9','UNKNOWN',datetime('now'),datetime('now'))");
    $db->exec("INSERT INTO sessions (visitor_id,session_id,ip) VALUES ('geo1','geoSession','1.1.1.1')");
    $groups = array_column(vjt_get_countries(), 'visitors', 'code');
    kssmi_quality_assert($groups['UNKNOWN'] === 3 && vjt_get_visitors_list(['country'=>'UNKNOWN'])['total'] === 3, 'drill-down matches null, empty and literal Unknown');
    kssmi_quality_assert(vjt_get_visitors_list(['country'=>'DE'])['total'] === 1, 'known country still matches');
    $db->exec("INSERT OR REPLACE INTO geo_cache (ip, country) VALUES ('9.9.9.9','')");
    vjt_resolve_geo('9.9.9.9');
    kssmi_quality_assert((int)$db->query('SELECT count(*) FROM geo_queue')->fetchColumn() === 2, 'empty cache entry is retried');
    foreach ([null, [], ['country'=>['iso_code'=>'XX']]] as $miss) {
        $db->exec('UPDATE geo_queue SET next_attempt_at=0');
        kssmi_quality_assert(vjt_process_geo_queue(1, static fn() => $miss) === 0, 'miss must stay queued');
    }
    $pending = $db->query("SELECT * FROM geo_queue WHERE ip='1.1.1.1'")->fetch();
    kssmi_quality_assert($pending['attempts'] == 3 && $pending['next_attempt_at'] > time()+1100, 'exponential backoff');
    $found = static fn() => ['country'=>['iso_code'=>'AU']];
    kssmi_quality_assert(vjt_process_geo_queue(1, $found) === 1, 'due task can progress past failed task');
    kssmi_quality_assert(vjt_process_geo_queue(1, $found) === 0, 'do not retry early');
    $db->exec('UPDATE geo_queue SET next_attempt_at=0');
    kssmi_quality_assert(vjt_process_geo_queue(1, $found) === 1, 'retry resolves without city');
    kssmi_quality_assert(vjt_get_visitors_list(['country'=>'AU'])['total'] === 3, 'backfill only missing countries');
    kssmi_quality_assert($db->query("SELECT country FROM sessions WHERE session_id='geoSession'")->fetchColumn() === 'AU', 'session backfilled');
    kssmi_quality_assert(vjt_get_visitors_list(['country'=>'DE'])['total'] === 1, 'preserve known country');
    kssmi_quality_assert(vjt_resolve_geo('1.1.1.1')['country'] === 'AU', 'resolved country cached');

    // ── Source attribution classification ──
    kssmi_quality_assert(vjt_classify_source(['referrer' => 'https://kssmi.com/en/product/test']) === 'internal', 'Kssmi self-referral');
    kssmi_quality_assert(vjt_classify_source(['referrer' => 'https://www.google.com/search?q=optical+lenses']) === 'search', 'organic search');
    kssmi_quality_assert(vjt_classify_source(['referrer' => 'https://www.bing.com/chat?q=lens+supplier']) === 'ai', 'Bing chat AI referral');
    kssmi_quality_assert(vjt_classify_source(['referrer' => 'https://www.linkedin.com/feed/']) === 'social', 'owned social channel');
    kssmi_quality_assert(vjt_classify_source(['utm_source' => 'linkedin', 'utm_medium' => 'paid-social']) === 'ads', 'paid campaign overrides referrer');
    kssmi_quality_assert(vjt_classify_source(['referrer' => 'https://supplier-directory.example/listing']) === 'other', 'unknown referral remains explicit');

    vjt_upsert_visitor([
        'visitor_id' => 'vjtv_source_snapshot',
        'site_language' => 'EN',
    ]);
    vjt_upsert_session([
        'session_id' => 'vjts_source_snapshot',
        'visitor_id' => 'vjtv_source_snapshot',
        'referrer' => 'https://chatgpt.com/c/example',
        'landing_url' => 'https://kssmi.com/en/',
    ]);
    $source = $db->query("SELECT source_slug, source_host, source_type, source_model_version
        FROM sessions WHERE session_id='vjts_source_snapshot'")->fetch();
    kssmi_quality_assert($source['source_slug'] === 'chatgpt', 'source slug is normalized');
    kssmi_quality_assert($source['source_host'] === 'chatgpt.com', 'source host is normalized');
    kssmi_quality_assert($source['source_type'] === 'ai', 'source type is persisted');
    kssmi_quality_assert((int)$source['source_model_version'] === VJT_SOURCE_MODEL_VERSION, 'source rule version is persisted');

    echo "VJT UTC/IP/source runtime test passed.\n";
} finally {
    kssmi_quality_remove_tree($testDirectory);
}
