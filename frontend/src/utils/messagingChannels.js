import { access } from './access';

// The messaging channels on the Communications screen. The chat, broadcast, list and
// history screens (components/WhatsApp*.jsx) take one of these and read every collection,
// callable and label from it, so WhatsApp and Arattai share one set of screens.
// `views` lists the screens a channel has.
export const CHANNELS = {
  // WhatsApp keeps only the chat inbox: parents still write in. Its broadcasts, audience
  // lists and broadcast history were retired (docs/adr/0006-whatsapp-inbox-kept-broadcasts-retired.md);
  // their stored data is left as it is.
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp',
    permKey: 'whatsapp_sender',
    basePath: '/whatsapp',
    views: ['chats'],
    conversations: 'whatsapp_conversations',
    fn: { send: 'sendWhatsAppMessage', react: 'sendWhatsAppReaction' },
    // The server writes the outgoing message itself; the screen adds its own copy.
    passesMessageKey: false,
  },
  arattai: {
    id: 'arattai',
    label: 'Arattai',
    permKey: 'arattai_sender',
    basePath: '/whatsapp/arattai',
    views: ['chats', 'broadcast', 'lists', 'history'],
    auditPrefix: 'ARATTAI',
    conversations: 'arattai_conversations',
    broadcastLogs: 'arattai_broadcast_logs',
    lists: 'arattai_lists',
    history: 'arattai_history',
    configDoc: 'arattai_main',
    headersFolder: null,
    // No react: Arattai's Business API has no documented reaction call; reactions only display.
    fn: { send: 'sendArattaiMessage', broadcast: 'sendArattaiBroadcast' },
    // The screen creates the message and the server fills in the result at the same key.
    passesMessageKey: true,
    // Arattai's list prices (arattaibusiness.in/pricing.html, Nov 2026). Schools get 1 million
    // free transactional/authentication messages a month, so most estimates are really ₹0.
    rates: { UTILITY: 0.06, AUTHENTICATION: 0.06, MARKETING: 0.5 },
    billingNote: 'Educational institutions get 1 million free Transactional messages a month (every account gets 5,000); Promotional messages are always paid. Replies within 48 hours of a parent’s message are free.',
    numberLabel: 'Arattai (mobile) Number',
  },
};

/** The channel's permissions for this user: { any, access, broadcast, manage }. */
export function channelPerms(channel, userData) {
  return access(userData).channel(channel.id);
}

/** Where the Communications link should land for this user: the first channel they can use. */
export function communicationsPath(userData) {
  // Arattai first: it's the school's main channel; WhatsApp is the fallback.
  const first = [CHANNELS.arattai, CHANNELS.whatsapp].find(c => channelPerms(c, userData).any);
  return first ? first.basePath : CHANNELS.whatsapp.basePath;
}
