<?php
declare(strict_types=1);
if (PHP_SAPI!=='cli') exit;
require_once __DIR__.'/../public/api/product-heat.php';
function expect_rank($condition,$label) {
    if (!$condition) throw new RuntimeException($label);
}
$db=new PDO('sqlite::memory:');
$db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$db->exec("CREATE TABLE pageviews(id INTEGER PRIMARY KEY, visitor_id TEXT, session_id TEXT, url TEXT, visited_at TEXT, is_engaged INTEGER DEFAULT 0,active_duration_seconds INTEGER DEFAULT 0,max_scroll_depth INTEGER DEFAULT 0, product_cards TEXT DEFAULT '{}',step_order INTEGER DEFAULT 1);
CREATE TABLE contact_events(vjt_visitor_id TEXT,page_path TEXT,product_sku TEXT,channel TEXT,server_verified INTEGER,event_type TEXT,status TEXT,occurred_at TEXT)");
$now=time();
$date=gmdate('Y-m-d H:i:s',$now-60);
$page=$db->prepare("INSERT INTO pageviews(visitor_id,session_id,url,visited_at) VALUES(?,?,?,?)");
$contact=$db->prepare("INSERT INTO contact_events VALUES(?, '', 'KAO-001', 'inquiry', ?, 'submission_success','success',?)");
foreach(range(1,6) as $i) {
    $page->execute(["u$i","s$i",'/product/',$date]);
    $page->execute(["u$i","s$i",$i%2?'/product/kao-001/':'/ar/product/ks-6134-acetate-optical-frame/',$date]);
    $page->execute(["u$i","s$i",'/product/ks-6001-metal-optical-frames/',$date]);
    $contact->execute(["u$i",0,$date]);
    vjt_merge_product_cards($db,"u$i","s$i",'/product/',1,['KS-6134'=>2,'BAD'=>2]);
    vjt_merge_product_cards($db,"u$i","s$i",'/product/',1,['KS-6134'=>1]);
    if ($i===4) expect_rank(catalog_heat($db,$now)===[],'sparse sample');
}
expect_rank($db->query('SELECT product_cards FROM pageviews WHERE id=1')->fetchColumn()==='{"KS-6134":2}','monotone clicks');
expect_rank(catalog_exposure($db,$now)===['KS-6134'=>1],'exposure bands');
expect_rank(catalog_exposure($db,$now+31*86400)===[],'expired impressions');
$initial=catalog_heat($db,$now);
expect_rank(count($initial)===2 && isset($initial['KS-6134']),'merged history');
for ($i=0;$i<50;$i++) $page->execute(['u1','s1','/product/kao-001/',$date]);
expect_rank($initial===catalog_heat($db,$now),'refreshes deduplicated');
$contact->execute(['u1',1,$date]);
expect_rank(catalog_heat($db,$now)['KS-6134']>$initial['KS-6134'],'verified inquiry');
expect_rank(catalog_heat($db,$now+91*86400)===[],'expired data');
foreach (require __DIR__.'/../public/api/product-aliases.php' as $old=>$new) {
    expect_rank(vjt_contact_page_context($old)[1]===vjt_contact_page_context('/zh'.$new)[1] && vjt_contact_page_context($old)[1]!== '',$old);
}
echo "Heat, privacy thresholds, attribution and aliases OK\n";
