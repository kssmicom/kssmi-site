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

    // A visitor may be active through last_seen_at, a session, a linked inquiry, or all three.
    $db->beginTransaction();
    $db->exec("INSERT INTO visitors(visitor_id,last_seen_at) VALUES
        ('no-session','2026-03-03 00:00:00'), ('both','2026-03-03 00:00:00'),
        ('converted','2025-01-01 00:00:00'), ('inactive','2025-01-01 00:00:00')");
    $db->exec("INSERT INTO sessions(session_id,visitor_id,started_at,last_seen_at,referrer) VALUES
        ('mixed','both','2026-03-03 00:00:00','2026-03-03 00:05:00','https://www.bing.com/chat'),
        ('past','converted','2025-01-01 00:00:00','2025-01-01 00:05:00','https://www.google.com/'),
        ('ignored','inactive','2025-01-01 00:00:00','2025-01-01 00:05:00','')");
    $add->execute(['linked-old-session','2026-03-10 00:00:00','converted','past']);
    $add->execute(['linked-old-repeat','2026-03-11 00:00:00','converted','past']);
    $report = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert($report['totalVisitors'] === 3 && $report['totalSessions'] === 2
        && $report['totalLeads'] === 1 && $report['totalCore'] === 2
        && $report['aiReferrals'][0]['platform'] === 'copilot', 'overview activity paths and deduplication');

    // The same referrer can yield different channels when tagged or on another path.
    $db->exec("INSERT INTO sessions(session_id,visitor_id,started_at,referrer,utm_medium) VALUES
        ('chat-again','both','2026-03-04 00:00:00','https://www.bing.com/chat',''),
        ('paid','both','2026-03-04 00:01:00','https://www.bing.com/chat','cpc'),
        ('search','both','2026-03-04 00:02:00','https://www.bing.com/search','')");
    $repeat = vjt_get_overview(null, 'days', $now);
    kssmi_quality_assert($repeat['totalSessions'] === 5 && $repeat['totalVisitors'] === 3
        && $repeat['aiReferrals'][0]['sessions'] === 2 && $repeat['aiReferrals'][0]['visitors'] === 1
        && $repeat['topReferrerStats']['bing.com']['sessions'] === 3
        && $repeat['topReferrerStats']['UTM: (source not set) / cpc']['sessions'] === 1,
        'repeated referrals preserve Bing Chat, organic search and paid campaign distinctions');
    foreach (vjt_source_catalog() as $channel => $domains) {
        foreach ($domains as $domain) {
            kssmi_quality_assert(vjt_source_from_host($domain) === $channel
                && vjt_source_from_host('sub.' . strtoupper($domain)) === $channel, "source classification for $domain");
        }
    }
    kssmi_quality_assert(vjt_source_from_host('notgoogle.com') === 'other'
        && vjt_source_from_host('google.com.example') === 'other', 'source catalog respects domain boundaries');
    $db->rollBack();

    // The GSC API includes both dates. UTC midnight may be a different local day.
    foreach ([
        [7, '2026-01-05T00:30:00+08:00', '2025-12-27', '2026-01-02'],
        [28, '2024-03-02T12:00:00Z', '2024-02-02', '2024-02-29'],
        [90, '2026-04-03T12:00:00Z', '2026-01-02', '2026-04-01'],
    ] as [$days, $instant, $start, $end]) {
        $range = vjt_gsc_query_period($days, new DateTimeImmutable($instant));
        kssmi_quality_assert($range === ['days'=>$days, 'start_date'=>$start, 'end_date'=>$end],
            "GSC inclusive UTC range for $days days");
    }

    $db->beginTransaction();
    $db->exec("INSERT INTO visitors(visitor_id) VALUES ('one'), ('two')");
    $db->exec("INSERT INTO sessions(session_id, visitor_id) VALUES ('s1','one'), ('s2','two')");
    $view = $db->prepare("INSERT INTO pageviews(session_id, visitor_id, url, visited_at, duration_seconds)
        VALUES (?, ?, ?, ?, ?)");
    foreach ([
        ['days', '2026-03-01 16:00:00', 30, '2026-03-02'],
        ['months', '2025-03-31 16:00:00', 12, '2025-04'],
        ['years', '2021-12-31 16:00:00', 5, 2022],
    ] as [$period, $start, $size, $firstKey]) {
        $db->exec('DELETE FROM pageviews');
        $before = (new DateTimeImmutable($start, new DateTimeZone('UTC')))->modify('-1 second')->format('Y-m-d H:i:s');
        $view->execute(['s1','one','/before/', $before, 100]);
        $view->execute(['s1','one','/start/', $start, 2]);
        $view->execute(['s2','two','/end/', '2026-03-31 02:30:00', 4]);
        $view->execute(['s2','two','/future/', '2026-03-31 02:30:01', 100]);
        $traffic = vjt_get_traffic_data($period, $now);
        $trend = $traffic['trend'];
        kssmi_quality_assert(count($trend) === $size && array_key_first($trend) === $firstKey
            && reset($trend) === 1 && end($trend) === 1 && array_sum($trend) === 2,
            "Traffic $period includes both boundaries and all calendar buckets");
        if ($period === 'months') {
            kssmi_quality_assert(isset($trend['2026-02'], $trend['2025-12'], $trend['2026-01']), 'month-end rollover');
        }
        $urls = array_column($traffic['topPages'], 'url');
        sort($urls);
        kssmi_quality_assert($traffic['totalPageviews'] === 2 && $traffic['uniqueUrls'] === 2
            && $urls === ['/end/', '/start/'] && $traffic['avgDwellAll'] == 3
            && $traffic['totalSessions'] === 2 && $traffic['bounceRate'] == 100,
            "Traffic $period cards and ranking use the chart window");
    }
    $db->exec("UPDATE pageviews SET visited_at='2026-03-01 16:00:00' WHERE url='/start/'");
    $add->execute(['prior-lead','2026-03-01 15:59:59','one','s1']);
    $add->execute(['current-lead','2026-03-31 02:30:00','two','s2']);
    $db->exec("UPDATE contact_events SET page_path = CASE vjt_session_id WHEN 's1' THEN '/start/' ELSE '/end/' END");
    $traffic = vjt_get_traffic_data('days', $now);
    $leads = array_column($traffic['topPages'], 'submissions', 'url');
    kssmi_quality_assert($leads['/start/'] === 0 && $leads['/end/'] === 1 && $traffic['bounceRate'] == 50,
        'only leads inside the window affect page attribution and bounce rate');

    $legacy = vjt_get_traffic_data('2026-03-31 00:00:00', $now);
    kssmi_quality_assert($legacy['totalPageviews'] === 1 && count($legacy['dailyTrend']) === 30
        && count($legacy['monthlyTrend']) === 12 && count($legacy['yearlyTrend']) === 5, 'legacy UTC cutoff');

    $db->exec('DELETE FROM pageviews');
    foreach (['kids-eyewear','kids-optical-frames','kids-sunglasses','kao-001/2'] as $category) {
        $view->execute(['s2','two',"/product/$category/", $start, 0]);
    }
    $view->execute(['s1','one','https://kssmi.com/zh/product/kao-001-acetate-optical-frame/?ref=test', $start, 0]);
    $view->execute(['s1','one','/product/kao-001/', $start, 0]);
    $products = vjt_get_products();
    kssmi_quality_assert(count($products) === 1 && $products[0]['sku'] === 'KS-6134'
        && $products[0]['views'] === 2 && $products[0]['visitors'] === 1, 'Products group by SKU, excluding categories');
    foreach (['KAO-001', 'KAO-001-ACETATE-OPTICAL-FRAME', 'KS-6134'] as $filter) {
        $matches = vjt_get_visitors_list(['product_sku'=>$filter]);
        kssmi_quality_assert(array_column($matches['items'], 'visitor_id') === ['one'], 'SKU and legacy links agree');
    }
    kssmi_quality_assert(vjt_get_visitors_list(['product_sku'=>'KIDS-EYEWEAR'])['total'] === 0,
        'invalid product filter never matches category visitors');

    $view->execute(['s1','one','/product', $start, 0]);
    $db->exec("UPDATE pageviews SET step_order=10 WHERE url='/product'");
    vjt_merge_product_cards($db,'one','s1','/product',10,['KS-6134'=>2,'KS-6003'=>1]);
    $metrics=array_column(vjt_get_products(),null,'sku');
    kssmi_quality_assert($metrics['KS-6134']['clicks']===1 && $metrics['KS-6003']['impressions']===1
        && $metrics['KS-6003']['clicks']===0,'card-only products and clicks appear in dashboard');

    // One returning visitor, one who only saw the SKU before the selected day.
    $db->exec("UPDATE visitors SET first_seen_at='2025-01-01 00:00:00'");
    $skuPath = '/product/kao-001/';
    $view->execute(['s2','two',$skuPath, '2026-03-30 15:59:59', 1]);
    $view->execute(['s2','two','/product/kao-002/', '2026-03-31 01:00:00', 1]);
    $view->execute(['s1','one',$skuPath, '2026-03-30 16:00:00', 1]);
    $view->execute(['s1','one',$skuPath, '2026-03-31 15:59:59', 1]);
    $view->execute(['s1','one',$skuPath, '2026-03-31 16:00:00', 1]);
    $dayFilter = ['product_sku'=>'KAO-001', 'prod_date_from'=>'2026-03-31', 'prod_date_to'=>'2026-03-31'];
    $bySku = array_column(vjt_get_products('2026-03-31', '2026-03-31'), null, 'sku');
    $returning = vjt_get_visitors_list($dayFilter);
    kssmi_quality_assert($bySku['KS-6134']['views'] === 2 && $bySku['KS-6134']['visitors'] === $returning['total']
        && array_column($returning['items'], 'visitor_id') === ['one'], 'product activity matches returning visitors at both Beijing boundaries');
    kssmi_quality_assert(vjt_get_visitors_list($dayFilter + ['date_from'=>'2026-03-31'])['total'] === 0,
        'first visit and product activity are independent filters');
    foreach ([
        ['prod_date_from'=>'2026-03-31'],
        ['prod_date_to'=>'2026-03-30'],
        ['prod_date_from'=>'2026-04-01', 'prod_date_to'=>'2026-03-31'],
        ['prod_date_from'=>'2026-02-30'],
        [],
    ] as $dates) {
        $rows = array_column(vjt_get_products($dates['prod_date_from'] ?? '', $dates['prod_date_to'] ?? ''), null, 'sku');
        $list = vjt_get_visitors_list($dates + ['product_sku'=>'KAO-001']);
        kssmi_quality_assert(($rows['KS-6134']['visitors'] ?? 0) === $list['total'], 'product ranges agree across views');
    }
    $view->execute(['s2','two',$skuPath, '2026-03-31 01:00:00', 1]);
    $paged = $dayFilter + ['sort_by'=>'visitor_id', 'sort_order'=>'asc', 'per_page'=>1];
    kssmi_quality_assert(vjt_get_visitors_list($paged)['items'][0]['visitor_id'] === 'one'
        && vjt_get_visitors_list($paged + ['page'=>2])['items'][0]['visitor_id'] === 'two',
        'product dates survive sorted pagination');
    $db->rollBack();
    kssmi_quality_assert(vjt_get_traffic_data('days', $now)['totalPageviews'] === 0 && !$db->inTransaction(),
        'empty Traffic snapshot releases its transaction');

    // A TTL alone cannot distinguish adjacent days or a pre-fix reporting window.
    $period = vjt_gsc_query_period(7, new DateTimeImmutable('2026-01-04T00:00:00Z'));
    $cache = $period + ['ok'=>true, 'cached_at'=>time()];
    kssmi_quality_assert(vjt_gsc_cache_matches($cache, $period)
        && !vjt_gsc_cache_matches($cache, vjt_gsc_query_period(7, new DateTimeImmutable('2026-01-05T00:00:00Z')))
        && !vjt_gsc_cache_matches(['start_date'=>'2025-12-26'] + $cache, $period)
        && !vjt_gsc_cache_matches(['cached_at'=>time()-3601] + $cache, $period), 'GSC cache is bound to both dates and TTL');

    foreach ([['date_from'=>'2026-02-29'], ['date_from'=>'2026-05-02','date_to'=>'2026-05-01']] as $invalid) {
        foreach (['vjt_get_leads_list', 'vjt_get_visitors_list'] as $read) {
            try {
                $read($invalid);
                kssmi_quality_assert(false, "$read must reject an invalid range");
            } catch (InvalidArgumentException $expected) {}
        }
    }

    $db->beginTransaction();
    $insert = $db->prepare("INSERT INTO visitors(visitor_id, country, first_seen_at) VALUES (?, ?, ?)");
    for ($i=1; $i<=101; $i++) {
        $id = sprintf('v%03d', $i);
        $insert->execute([$id, $i === 1 ? 'DE' : '', '2026-02-28 16:00:00']);
        $add->execute([$id,'2026-02-28 16:00:00','','']);
    }
    $pageTwo = ['page'=>2, 'per_page'=>100];
    foreach (['vjt_get_leads_list', 'vjt_get_visitors_list'] as $read) {
        $last = $read($pageTwo);
        kssmi_quality_assert($last['page'] === 2 && count($last['items']) === 1, "$read last page");
    }
    $db->exec("DELETE FROM visitors WHERE visitor_id='v101'");
    $db->exec("DELETE FROM contact_events WHERE event_id='v101'");
    foreach (['vjt_get_leads_list', 'vjt_get_visitors_list'] as $read) {
        $last = $read($pageTwo);
        kssmi_quality_assert($last['page'] === 1 && count($last['items']) === 100, "$read clamps after deletion");
    }
    kssmi_quality_assert(vjt_get_leads_list($pageTwo + ['skip_count'=>true])['items'] === [], 'CSV reaches EOF after a full batch');
    foreach ([['status'=>'intent'], ['status'=>'error'], ['channel'=>'whatsapp'], ['channel'=>'mailto']] as $obsolete) {
        kssmi_quality_assert(vjt_get_leads_list($obsolete)['total'] === 0, 'legacy Core filters cannot widen a Leads export');
    }
    $db->exec("INSERT INTO sessions(session_id,visitor_id,started_at,last_seen_at,utm_source) VALUES
        ('s3','v001','2026-03-03 00:00:00','2026-03-03 00:00:03','facebook'),
        ('s1','v001','2026-03-01 00:00:00','2026-03-01 00:00:01',''),
        ('s2','v001','2026-03-02 00:00:00','2026-03-02 00:00:02','google')");
    $add->execute(['linked1','2026-03-01 00:00:00','v001','s1']);
    $add->execute(['linked2','2026-03-02 00:00:00','v001','s2']);
    $counts = array_column(vjt_get_countries(), null, 'code');
    kssmi_quality_assert($counts['UNKNOWN']['visitors'] === 99 && $counts['DE']['visitors'] === 1
        && $counts['DE']['sessions'] === 3 && $counts['DE']['submissions'] === 1, 'country counts deduplicate repeat leads');
    $filters = ['search'=>'ger', 'source'=>'search', 'sessions_min'=>'3', 'sessions_max'=>'3',
        'submissions_min'=>'1', 'submissions_max'=>'1', 'session_time_min'=>'6'];
    $matched = vjt_get_visitors_list($filters);
    kssmi_quality_assert($matched['total'] === 1 && $matched['items'][0]['visitor_id'] === 'v001'
        && $matched['items'][0]['session_time'] === 6, 'first non-direct source, aggregate filters and country search');
    $params = vjt_visitor_params(['date_from'=>'2026-03-01', 'date_to'=>'2026-03-01', 'vp'=>'2',
        'sort'=>'visitor_id', 'order'=>'asc', 'sessions_max'=>'0', 'export_visitors_csv'=>'1']);
    kssmi_quality_assert(!isset($params['vp']) && !isset($params['export_visitors_csv'])
        && isset($params['date_from'], $params['date_to'], $params['sessions_max']), 'paging retains dates and zero filters');
    $filters = vjt_visitor_filters($params);
    $csv = fopen('php://memory', 'w+');
    vjt_write_visitors_csv($csv, $filters + ['page'=>2, 'per_page'=>1]);
    rewind($csv);
    fgetcsv($csv);
    $ids = [];
    while (($row = fgetcsv($csv)) !== false) $ids[] = $row[0];
    fclose($csv);
    kssmi_quality_assert(count($ids) === 99 && $ids[0] === 'v002' && end($ids) === 'v100'
        && $ids === array_column(vjt_get_visitors_list($filters + ['per_page'=>100])['items'], 'visitor_id'),
        'CSV ignores pagination but preserves the filtered order');
    foreach (['visitor_id','first_seen_at','last_seen_at','country','device_type','browser',
        'sessions','submissions','session_time','source'] as $column) {
        $sort = ['sort_by'=>$column, 'per_page'=>50];
        $first = vjt_get_visitors_list($sort)['items'];
        $second = vjt_get_visitors_list($sort + ['page'=>2])['items'];
        kssmi_quality_assert(count(array_unique(array_column(array_merge($first, $second), 'visitor_id'))) === 100,
            "stable visitor pagination by $column");
    }
    $db->rollBack();

    // Exceed the former 100k cutoff without retaining the exported rows in PHP.
    $db->beginTransaction();
    $db->exec("WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<100001)
        INSERT INTO visitors(visitor_id) SELECT printf('v%06d', n) FROM seq");
    $csv = tmpfile();
    kssmi_quality_assert($csv !== false, 'create temporary CSV');
    vjt_write_visitors_csv($csv, ['sort_by'=>'visitor_id', 'sort_order'=>'asc']);
    rewind($csv);
    fgetcsv($csv);
    $count = 0;
    while (($row = fgetcsv($csv)) !== false) {
        kssmi_quality_assert($row[0] === sprintf('v%06d', ++$count), 'visitor CSV order and uniqueness');
    }
    fclose($csv);
    kssmi_quality_assert($count === 100001, 'visitor CSV exceeds former row cap');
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

    echo "VJT data quality and dashboard runtime tests passed.\n";
} finally {
    kssmi_quality_remove_tree($testDirectory);
}
