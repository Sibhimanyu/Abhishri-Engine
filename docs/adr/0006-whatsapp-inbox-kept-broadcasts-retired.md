# WhatsApp: keep the chat inbox, retire broadcasts and contact lists

Arattai is the school's main channel. WhatsApp (through Fast2SMS) had its own ~1,000 lines of
broadcast, list and template code beside Arattai's, with weaker permission checks and a broken
"Clear logs" button. Parents still write in on WhatsApp (about 200 incoming messages in the 30 days
to 2026-11-30), so on 2026-12-03 the inbox stays and the rest goes: WhatsApp now has only Live Chats
(replies and reactions). Broadcasts, audience lists, broadcast history, template sync and "Clear logs"
were removed. The shared broadcast and list screens stay for Arattai.

## Consequences

- Removed Cloud Functions `sendWhatsAppBroadcast` and `syncWhatsAppTemplates` must be deleted on deploy.
- Stored data is left alone: `whatsapp_lists`, `whatsapp_history`, `configs/whatsapp_main/templates`,
  the RTDB `whatsapp_broadcast_logs`/`whatsapp_batch_map`, and `whatsapp_headers` in Storage. Their
  rules stay until someone decides to delete the data.
- The webhook still matches delivery receipts to old broadcasts; that code can go once no receipts for
  them can arrive (check).
- The `whatsapp_sender` `broadcast` and `manage` keys now only open the inbox.
