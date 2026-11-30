<?php
declare(strict_types=1);
// Share a finance document (quotation, invoice, commercial, ...): by app notification, by email from the person's own mailbox
// (so a copy sits in their Sent folder), or both. The Excel copy is attached to the email.
//   GET  finance/doc/{id}/share   -> colleagues and mail options
//   POST finance/doc/{id}/share   {how:'app'|'mail'|'both', user_ids:[], to:'a@b.com, c@d.com', via:'mine'|'system', subject, message}
require_once __DIR__ . '/sharesend.php';

function fsh_ensure(): void {
    static $d = false; if ($d) return; $d = true;
    try { if (!one("SHOW TABLES LIKE 'fin_doc_shares'")) db()->exec('CREATE TABLE IF NOT EXISTS fin_doc_shares (doc_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL, shared_by INT UNSIGNED NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (doc_id,user_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'); }
    catch (Throwable $e) { error_log('fin_doc_shares: ' . $e->getMessage()); }
}
/** Was this document shared with the person (so they may open it, read only)? */
function fsh_has(int $uid, int $docId): bool { fsh_ensure(); try { return (bool)one('SELECT 1 FROM fin_doc_shares WHERE doc_id=? AND user_id=?', [$docId, $uid]); } catch (Throwable $e) { return false; } }

function fsh_route(array $u, array $d, string $method, array $b): void {
    $uid = (int)$u['id']; fsh_ensure();
    if ($method === 'GET') {
        $people = array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'], 'department' => $r['department'], 'has_email' => (bool)$r['email']], all('SELECT u.id,u.name,u.email,(SELECT dp.name FROM departments dp WHERE dp.id=u.department_id) AS department FROM users u WHERE u.active=1 AND u.archived_at IS NULL AND u.id<>? ORDER BY u.name', [$uid]));
        out(['people' => $people, 'mail' => share_mail_options($u), 'number' => $d['number'], 'client' => $d['client_name']]);
    }
    if ($method !== 'POST') fail('Bad request', 404);
    $how = in((string)($b['how'] ?? ''), ['app', 'mail', 'both'], 'app'); $ids = array_values(array_unique(array_map('intval', (array)($b['user_ids'] ?? []))));
    $people = []; foreach ($ids as $i) { if ($i === $uid) continue; $p = one('SELECT id,name,email FROM users WHERE id=? AND active=1 AND archived_at IS NULL', [$i]); if ($p) $people[] = $p; }
    $extra = trim((string)($b['to'] ?? '')); $msg = trim((string)($b['message'] ?? '')); $label = (['proforma' => 'Quotation', 'invoice' => 'Invoice', 'commercial' => 'Commercial', 'receipt' => 'Receipt', 'requisition' => 'Requisition'][$d['doc_type']] ?? 'Document') . ' ' . $d['number'];
    $wantApp = $how === 'app' || $how === 'both'; $wantMail = $how === 'mail' || $how === 'both'; $done = [];
    if ($wantApp && !$people) fail('Tick at least one colleague to notify in the app');
    $addr = [];
    if ($wantMail) {
        foreach ($people as $p) if ($p['email']) $addr[strtolower($p['email'])] = $p['email'];
        if ($extra !== '') foreach (share_emails($extra) as $e) $addr[strtolower($e)] = $e;
        if (!$addr) fail('Choose a colleague or type an email address to send it to');
        if (count($addr) > 10) fail('You can send to up to 10 addresses at a time');
        if (!empty($d['seller']) === false) $d['seller'] = fx_settings();
        require_once __DIR__ . '/finexport.php'; [$bin, $fn] = fx_export_xlsx($d, true);
        $via = in((string)($b['via'] ?? ''), ['mine', 'system'], 'mine');
        $done[] = share_send_mail($u, $via, array_values($addr), (string)($b['subject'] ?? '') ?: ($label . ' from ' . ($d['seller']['company_name'] ?? 'Aerosub')), $msg, [[$fn, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', $bin]]);
    }
    if ($wantApp || $people) {   /* people picked in the app get to open it (read only), and a notification when that was asked for */
        foreach ($people as $p) { q('INSERT IGNORE INTO fin_doc_shares (doc_id,user_id,shared_by) VALUES (?,?,?)', [(int)$d['id'], (int)$p['id'], $uid]);
            if ($wantApp) notify((int)$p['id'], 'finance', $u['name'] . ' shared ' . $label . ' with you', $msg !== '' ? $msg : ($d['client_name'] ?? ''), '#/finance/' . (int)$d['id']); }
        if ($wantApp) $done[] = 'Notified ' . count($people) . ' colleague' . (count($people) > 1 ? 's' : '') . ' in the app';
    }
    log_act($uid, 'fin_shared', $label . ' (' . $how . ')'); out(['ok' => true, 'done' => $done]);
}
