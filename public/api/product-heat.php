<?php
declare(strict_types=1);
require_once __DIR__.'/vjt-helpers.php';

// Count each consenting visitor at most once per product and signal in 90 days.
// Only coarse ranks leave the server, never visitor IDs or contact counts.
function catalog_heat(PDO $db, int $now): array {
    $start = gmdate('Y-m-d H:i:s', $now-90*86400);
    $end = gmdate('Y-m-d H:i:s',$now);
    $week = gmdate('Y-m-d H:i:s',$now-7*86400);
    $scalar = method_exists($db,'createFunction') ? 'createFunction' : 'sqliteCreateFunction';
    $db->$scalar('catalog_sku',static fn($url)=>vjt_contact_page_context($url)[1],1);
    $db->$scalar('catalog_model','vjt_contact_sku',1);
    $stmt=$db->prepare("WITH views AS (
        SELECT catalog_sku(url) sku, visitor_id vid, MAX(visited_at) latest,
            MAX(is_engaged OR active_duration_seconds>=15 OR max_scroll_depth>=60) engaged
        FROM pageviews WHERE visited_at BETWEEN :start AND :end AND visitor_id<>'' AND url LIKE '%/product/%'
        GROUP BY 1,2
    ), contacts AS (
        SELECT COALESCE(NULLIF(catalog_sku(page_path),''),catalog_model(product_sku)) sku,
            vjt_visitor_id vid, MAX(channel='inquiry' AND server_verified=1
            AND event_type='submission_success' AND status='success') lead,
            MAX(channel IN ('whatsapp','mailto') AND event_type='open_intent' AND status='intent') intent
        FROM contact_events WHERE occurred_at BETWEEN :start AND :end AND vjt_visitor_id<>''
        GROUP BY 1,2
    ), cards AS (
        SELECT j.key sku, p.visitor_id vid, MAX(j.value=2) clicked
        FROM pageviews p, json_each(p.product_cards) j
        WHERE p.visited_at BETWEEN :start AND :end AND p.visitor_id<>'' AND p.product_cards<>'{}'
        GROUP BY 1,2
    ), ctr AS (SELECT sku,COUNT(*) impressions,SUM(clicked) clicks FROM cards GROUP BY sku)
    SELECT v.sku,COUNT(*) visitors, SUM(engaged) engaged, SUM(latest>=:week) recent,
        SUM(COALESCE(lead,0)) leads, SUM(COALESCE(intent,0)) intents,
        COALESCE(MAX(impressions),0) impressions,COALESCE(MAX(clicks),0) clicks
    FROM views v LEFT JOIN contacts USING(sku,vid) LEFT JOIN ctr USING(sku)
    WHERE v.sku LIKE 'KS-%' GROUP BY v.sku HAVING COUNT(*)>=5");
    $stmt->execute(['start'=>$start,'end'=>$end,'week'=>$week]);
    $ranks=[];
    foreach($stmt as $row){
        $n=(int)$row['visitors'];
        $d=$n+12;
        $score=.35*min(1,10*$row['leads']/$d)+.25*min(1,5*$row['intents']/$d)
            +.15*$n/($n+30)+.10*$row['engaged']/$d
            +.10*$row['clicks']/($row['impressions']+20)+.05*$row['recent']/$d;
        $ranks[$row['sku']]=max(1,min(10,(int)round(10*$score)));
    }
    return $ranks;
}

// Coarse distinct-viewer bands only. Unknown and sparse cards share the
// exploration default. Include cards that have never received a click.
function catalog_exposure(PDO $db, int $now): array {
    $query=$db->prepare("SELECT j.key sku, COUNT(DISTINCT p.visitor_id) n
        FROM pageviews p, json_each(p.product_cards) j
        WHERE p.visited_at BETWEEN ? AND ? AND p.visitor_id<>'' AND p.product_cards<>'{}'
        GROUP BY j.key HAVING COUNT(DISTINCT p.visitor_id)>=5");
    $query->execute([gmdate('Y-m-d H:i:s',$now-30*86400),gmdate('Y-m-d H:i:s',$now)]);
    $bands=[];
    foreach ($query as $row) {
        $bands[$row['sku']]=$row['n']>=100 ? 3 : ($row['n']>=25 ? 2 : 1);
    }
    return $bands;
}

function catalog_snapshot(): array {
    if (!is_file(VJT_DB_PATH)) return [];
    $file=VJT_DATA_DIR.'/catalog-heat-v2.json';
    $lock=fopen($file.'.lock','c');
    if (!$lock) return [];
    try {
        if (!flock($lock,LOCK_EX|LOCK_NB)) return [];
        clearstatcache(true,$file);
        if (is_file($file) && filemtime($file)>time()-86400) {
            return json_decode(file_get_contents($file),true) ?: [];
        }
        $db=new PDO('sqlite:'.VJT_DB_PATH,null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
        $db->exec('PRAGMA query_only=ON');
        $now=time();
        $ranks=['heat'=>catalog_heat($db,$now),'exposure'=>catalog_exposure($db,$now)];
        if (file_put_contents($file.'.tmp',json_encode($ranks))!==false) rename($file.'.tmp',$file);
        return $ranks;
    } finally { fclose($lock); }
}
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME']??'')===__FILE__) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=1800');
    try {
        $snapshot=catalog_snapshot();
        $heat=(object)($snapshot['heat']??[]);
        echo json_encode(($_GET['catalog']??'')==='1'
            ? ['heat'=>$heat,'exposure'=>(object)($snapshot['exposure']??[])] : $heat);
    }
    catch(Throwable $e) { echo '{}'; }
}
