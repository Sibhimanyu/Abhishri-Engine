import { Spinner } from './Spinner';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import ImageViewer from './ImageViewer';
import { ref, onValue, push, update, set, remove, runTransaction, child } from 'firebase/database';
import { rtdb } from '../firebase';
import { httpsCallable, getFunctions } from 'firebase/functions';
import { Search, Send, ArrowLeft, Clock, Check, CheckCheck, MessageSquare, AlertCircle, SmilePlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CHANNELS } from '../utils/messagingChannels';
import { QUICK_EMOJIS, reactionChips, emojiToSend } from '../utils/reactions';
import { notify } from '../ui/dialogs';
import Button from '../ui/Button';
import { EmptyState } from '../ui/Layout';
import { controlClass } from '../ui/styles';

const STATUS_RANK = { queued: 1, processing: 2, sent: 3, delivered: 4, read: 5, failed: 6, error: 6 };

/** Collapse records that share a messageId, keeping the one furthest along (ties: the later key). */
export function dedupeByMessageId(list) {
  const best = new Map();
  for (const m of list) {
    if (!m.messageId) continue;
    const cur = best.get(m.messageId);
    const r = STATUS_RANK[String(m.status || '').toLowerCase()] || 0;
    if (!cur || r >= cur.r) best.set(m.messageId, { m, r });
  }
  const keep = new Set([...best.values()].map((b) => b.m));
  return list.filter((m) => !m.messageId || keep.has(m));
}

function ChatImage({ src, onOpen }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative w-[260px] max-w-full aspect-[4/3] rounded-md overflow-hidden bg-black/5 dark:bg-white/10">
      {failed ? (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500">Image unavailable</div>
      ) : (
        <>
          {!loaded && <div className="absolute inset-0 animate-pulse motion-reduce:animate-none bg-black/10 dark:bg-white/10" />}
          <button type="button" onClick={onOpen} aria-label="View image" className="absolute inset-0 w-full h-full p-0 border-0 cursor-zoom-in">
            <img
              src={src}
              alt="Attachment"
              loading="lazy"
              decoding="async"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              className={`w-full h-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${loaded ? 'opacity-100' : 'opacity-0'}`}
            />
          </button>
        </>
      )}
    </div>
  );
}

export default function WhatsAppChats({ channel = CHANNELS.whatsapp }) {
  const { currentUser, userData } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [inputMsg, setInputMsg] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [pickerFor, setPickerFor] = useState(null);
  const messagesEndRef = useRef(null);
  const scrollRef = useRef(null);
  const stickRef = useRef(true);
  const [viewerSrc, setViewerSrc] = useState(null);

  // Fetch Conversations from RTDB
  useEffect(() => {
    const convosRef = ref(rtdb, channel.conversations);
    const unsub = onValue(convosRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const convosList = Object.entries(data)
          .map(([key, val]) => val.metadata)
          .filter(Boolean)
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        setConversations(convosList);
      } else {
        setConversations([]);
      }
      setInitialLoading(false);
    }, (error) => {
      console.error(`${channel.label} chats RTDB error:`, error);
      setInitialLoading(false);
    });
    return () => unsub();
  }, [channel.conversations, channel.label]);

  // Fetch Messages for Active Chat
  useEffect(() => {
    if (!activeChat) return;
    
    const safeKey = activeChat.phoneNumber.replace(/[.#$/[\]]/g, '_');
    const msgsRef = ref(rtdb, `${channel.conversations}/${safeKey}/messages`);
    
    stickRef.current = true;
    setMessagesLoading(true);
    setMessages([]); // clear old messages while loading

    // Reset unread count
    update(ref(rtdb, `${channel.conversations}/${safeKey}/metadata`), { unreadCount: 0 });

    const unsub = onValue(msgsRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const msgsList = Object.entries(data)
          .map(([key, val]) => ({ id: key, ...val }))
          .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        setMessages(dedupeByMessageId(msgsList));
      } else {
        setMessages([]);
      }
      setMessagesLoading(false);
    }, (error) => {
      console.error(`${channel.label} messages RTDB error:`, error);
      setMessagesLoading(false);
    });

    return () => unsub();
  }, [activeChat, channel.conversations, channel.label]);

  // Keep the chat pinned to the bottom unless the user has scrolled up.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, messagesLoading]);

  const handleReact = async (msg, emoji) => {
    setPickerFor(null);
    if (!channel.fn.react || !msg.messageId || !activeChat) return;
    try {
      await httpsCallable(getFunctions(), channel.fn.react)({
        to: activeChat.phoneNumber, messageId: msg.messageId, emoji: emojiToSend(msg.reactions, emoji),
      });
    } catch (err) {
      console.error('Reaction failed:', err);
      notify(err?.message || 'Could not send the reaction.', 'error');
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!inputMsg.trim() || !activeChat || isSending) return;

    const text = inputMsg.trim();
    setInputMsg('');
    setIsSending(true);
    
    const safeKey = activeChat.phoneNumber.replace(/[.#$/[\]]/g, '_');
    const functions = getFunctions();
    const sendMessage = httpsCallable(functions, channel.fn.send);

    let msgRef = null;
    try {
      msgRef = push(ref(rtdb, `${channel.conversations}/${safeKey}/messages`));
      const ts = Date.now();
      await set(msgRef, {
        message: text,
        direction: 'outbound',
        status: 'processing',
        timestamp: ts,
        to: activeChat.phoneNumber,
        from: 'system' // placeholder
      });

      await update(ref(rtdb, `${channel.conversations}/${safeKey}/metadata`), {
        lastMessage: text,
        timestamp: ts,
        phoneNumber: activeChat.phoneNumber,
        displayName: activeChat.displayName || activeChat.phoneNumber
      });

      // Call Cloud Function
      const sameKey = String(activeChat.phoneNumber).replace(/[^\d]/g, '') === safeKey;
      if (channel.passesMessageKey || sameKey) {
        // The server records the result (provider ids, or failed with the reason) on this message.
        await sendMessage({ to: activeChat.phoneNumber, text, messageKey: msgRef.key });
      } else {
        const result = await sendMessage({ to: activeChat.phoneNumber, text });
        const realMessageId = result.data?.messages?.[0]?.id || result.data?.message_id || result.data?.id || 'simulated';
        const serverKey = String(activeChat.phoneNumber).replace(/[^\d]/g, '');
        if (realMessageId !== 'simulated' && serverKey === safeKey) {
          // The send function files its own record of this message (keyed by the message ID,
          // updated by delivery receipts), so this optimistic copy would show it twice.
          await remove(msgRef);
        } else {
          await update(msgRef, { status: 'sent', messageId: realMessageId });
        }
      }

    } catch (err) {
      console.error("Send failed:", err);
      // The server marks the message failed itself; this covers a call that never got that far.
      // Only while still 'processing': a client-side timeout must not overwrite a real 'sent'.
      if (msgRef) {
        runTransaction(child(msgRef, 'status'), (s) =>
          (s == null || s === 'processing') ? 'failed' : undefined
        ).catch(() => {});
      }
    }
    setIsSending(false);
  };

  const filteredConvos = conversations.filter(c => 
    (c.displayName || '').toLowerCase().includes(search.toLowerCase()) || 
    (c.lastMessage || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="h-full min-h-0 p-4 md:p-6">
    <div className="flex h-full min-h-0 bg-brand-bg rounded-xl overflow-hidden border border-brand-card-border shadow-sm">
      
      {/* Sidebar: Conversations */}
      <div className={`w-full md:w-[320px] min-h-0 bg-brand-card flex flex-col border-r border-brand-card-border ${activeChat ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-brand-card-border">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-dim" size={16} />
            <input 
              type="text" 
              placeholder="Search chats..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Search chats"
              className={`w-full ${controlClass} pl-9`}
            />
          </div>
        </div>
        
        <div className="flex-1 min-h-0 overflow-y-auto">
          {initialLoading ? (
            <div className="p-8 flex justify-center"><Spinner className="h-6 w-6" /></div>
          ) : filteredConvos.length === 0 ? (
            <EmptyState compact icon={MessageSquare} title="No chats found." />
          ) : (
            filteredConvos.map(convo => {
              const isActive = activeChat?.phoneNumber === convo.phoneNumber;
              const date = new Date(convo.timestamp || 0);
              const isToday = date.toLocaleDateString() === new Date().toLocaleDateString();
              const timeStr = isToday ? date.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : date.toLocaleDateString();
              
              return (
                <div 
                  key={convo.phoneNumber} 
                  onClick={() => setActiveChat(convo)}
                  className={`flex items-start gap-3 p-4 cursor-pointer border-b border-brand-card-border transition-colors ${isActive ? 'bg-brand-primary/10' : 'hover:bg-black/5 dark:hover:bg-white/5'}`}
                >
                  <div className="w-10 h-10 rounded-full bg-brand-secondary/20 flex items-center justify-center text-brand-secondary font-bold text-lg shrink-0">
                    {(convo.displayName?.[0] || convo.phoneNumber?.[0] || '#').toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-baseline mb-1">
                      <span className="font-bold text-sm text-brand-text truncate">{convo.displayName || convo.phoneNumber}</span>
                      <span className="text-xs text-brand-text-dim shrink-0 ml-2">{timeStr}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-brand-text-dim truncate pr-2">{convo.lastMessage || 'Media'}</span>
                      {convo.unreadCount > 0 && (
                        <span className="w-5 h-5 rounded-full bg-brand-primary text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {convo.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className={`flex-1 min-w-0 min-h-0 flex flex-col bg-[#efeae2] dark:bg-[#0b141a] ${!activeChat ? 'hidden md:flex' : 'flex'}`}>
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center text-brand-text-dim opacity-50">
            <MessageSquare size={64} className="mb-4" />
            <p>Select a chat to start messaging</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="h-16 bg-[#f0f2f5] dark:bg-[#202c33] border-b border-brand-card-border flex items-center px-4 shrink-0">
              <Button variant="ghost" size="icon" icon={ArrowLeft} aria-label="Back to chats" className="md:hidden mr-1 -ml-2" onClick={() => setActiveChat(null)} />
              <div className="w-10 h-10 rounded-full bg-brand-secondary/20 flex items-center justify-center text-brand-secondary font-bold text-lg shrink-0 mr-3">
                {(activeChat.displayName?.[0] || '#').toUpperCase()}
              </div>
              <div>
                <h3 className="font-bold text-brand-text leading-tight">{activeChat.displayName || activeChat.phoneNumber}</h3>
                <p className="text-xs text-brand-text-dim">{/^u\d+$/.test(activeChat.phoneNumber) ? 'Number not shared' : activeChat.phoneNumber}</p>
              </div>
            </div>

            {/* Chat Messages */}
            <div ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; }} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2 relative bg-[#efeae2] dark:bg-[#0b141a] bg-contain bg-blend-multiply dark:bg-none bg-[url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')]">
              {messagesLoading ? (
                <div className="flex justify-center items-center h-full">
                  <Spinner />
                </div>
              ) : messages.map(msg => {
                const isInbound = msg.direction === 'inbound';
                const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
                const chips = reactionChips(msg.reactions);
                const canReact = !!channel.fn.react && isInbound && !!msg.messageId && msg.type !== 'revoke';
                
                return (
                  <div key={msg.id} className={`group flex items-center gap-1 ${isInbound ? 'justify-start' : 'justify-end'} ${chips.length ? 'mb-4' : ''}`}>
                    <div className={`relative max-w-[75%] min-w-0 rounded-lg px-3 py-2 shadow-sm ${isInbound ? 'bg-white dark:bg-[#202c33] text-black dark:text-[#e9edef]' : 'bg-[#d9fdd3] dark:bg-[#005c4b] text-black dark:text-[#e9edef]'}`}>
                      {msg.type === 'revoke' ? (
                        <p className="text-sm italic text-gray-500 flex items-center gap-1">
                          <span className="text-xs">🚫</span> This message was deleted
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {(msg.type === 'image' || msg.type === 'photo') && msg.imageData?.url && (
                            <ChatImage src={msg.imageData.url} onOpen={() => setViewerSrc(msg.imageData.url)} />
                          )}
                          {msg.type === 'sticker' && msg.imageData?.url && (
                            <img src={msg.imageData.url} alt="Sticker" className="w-32 h-32 object-contain" loading="lazy" decoding="async" />
                          )}
                          {msg.type === 'video' && msg.imageData?.url && (
                            <video controls src={msg.imageData.url} className="max-w-full rounded-md max-h-64" />
                          )}
                          {msg.type === 'audio' && (
                            /^https?:\/\//.test(msg.imageData?.url || '')
                              ? <audio controls preload="metadata" src={msg.imageData.url} className="w-full max-w-[240px] h-10" />
                              : <p className="text-xs italic text-brand-text-dim px-1 py-2">🎤 Voice message unavailable</p>
                          )}
                          {msg.type === 'document' && msg.imageData?.url && (
                            <a href={msg.imageData.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-lg hover:bg-black/10 transition-colors">
                              <span className="text-xl">📄</span>
                              <span className="min-w-0 flex flex-col">
                                <span className="text-sm font-medium underline truncate text-brand-primary">{msg.imageData.fileName || 'View Document'}</span>
                                {msg.imageData.size > 0 && <span className="text-[11px] text-gray-500">{msg.imageData.size >= 1048576 ? `${(msg.imageData.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(msg.imageData.size / 1024))} KB`}</span>}
                              </span>
                            </a>
                          )}
                          {msg.location?.url && (
                            <a href={msg.location.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-lg hover:bg-black/10 transition-colors">
                              <span className="text-sm font-medium underline truncate text-brand-primary">📍 {msg.location.name || 'Location'}</span>
                            </a>
                          )}
                          {msg.contact && (
                            <div className="flex items-center gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-lg">
                              <span className="text-xl">👤</span>
                              <span className="min-w-0 flex flex-col">
                                <span className="text-sm font-medium truncate">{msg.contact.name || 'Contact'}</span>
                                {(msg.contact.phones || []).map(p => <span key={p} className="text-xs text-gray-500">{p}</span>)}
                              </span>
                            </div>
                          )}
                          {msg.message && !msg.location && !msg.contact && <p className="text-sm whitespace-pre-wrap break-words">{msg.message}</p>}
                          {msg.imageData?.caption && <p className="text-sm whitespace-pre-wrap break-words">{msg.imageData.caption}</p>}
                        </div>
                      )}
                      <div className="mt-1 flex items-center justify-end gap-1 whitespace-nowrap">
                        <span className="text-[11px] leading-none text-gray-500 dark:text-gray-400">{timeStr}</span>
                        {!isInbound && (
                          <span
                            className={`text-[12px] ${msg.status === 'failed' ? 'text-red-500' : msg.status === 'read' ? 'text-blue-500' : 'text-gray-400'}`}
                            title={msg.status === 'failed' ? `Not sent${msg.error ? `: ${msg.error}` : ''}` : undefined}
                          >
                            {msg.status === 'failed' ? <AlertCircle size={12}/> : msg.status === 'processing' ? <Clock size={12}/> : msg.status === 'sent' ? <Check size={12}/> : <CheckCheck size={12}/>}
                          </span>
                        )}
                      </div>
                      {chips.length > 0 && (
                        <div className={`absolute -bottom-3 ${isInbound ? 'left-2' : 'right-2'} flex gap-1`}>
                          {chips.map(c => (
                            <button
                              key={c.emoji}
                              type="button"
                              disabled={!c.mine || !canReact}
                              onClick={() => handleReact(msg, c.emoji)}
                              title={c.mine && canReact ? 'Tap to remove your reaction' : undefined}
                              className={`flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[12px] leading-4 shadow-sm bg-white dark:bg-[#202c33] text-black dark:text-[#e9edef] ${c.mine ? 'border-brand-primary' : 'border-gray-200 dark:border-gray-600'} ${c.mine && canReact ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <span>{c.emoji}</span>
                              {c.count > 1 && <span className="text-[11px] text-gray-500 dark:text-gray-400">{c.count}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {canReact && (
                      <div className="relative order-last shrink-0">
                        <button
                          type="button"
                          aria-label="React"
                          onClick={() => setPickerFor(pickerFor === msg.id ? null : msg.id)}
                          className={`rounded-full p-1 text-gray-500 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity focus:opacity-100 ${pickerFor === msg.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-60'}`}
                        >
                          <SmilePlus size={16} />
                        </button>
                        {pickerFor === msg.id && (
                          <div className="absolute bottom-full left-0 z-20 mb-1 flex gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 shadow-lg dark:border-gray-600 dark:bg-[#202c33]">
                            {QUICK_EMOJIS.map(e => (
                              <button key={e} type="button" onClick={() => handleReact(msg, e)} className={`rounded-full px-0.5 text-lg transition-transform hover:scale-125 ${msg.reactions?.business?.emoji === e ? 'bg-black/10 dark:bg-white/10' : ''}`}>{e}</button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <form onSubmit={handleSend} className="h-16 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center px-4 gap-3 shrink-0">
              <input 
                type="text" 
                value={inputMsg}
                onChange={e => setInputMsg(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 bg-white dark:bg-[#2a3942] border-none rounded-lg py-2 px-4 focus:outline-none text-brand-text"
              />
              <button 
                type="submit" 
                disabled={!inputMsg.trim() || isSending}
                className="w-10 h-10 rounded-full bg-brand-primary flex items-center justify-center text-white disabled:opacity-50 transition-opacity"
              >
                {isSending ? (
                  <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
                ) : (
                  <Send size={18} className="-translate-x-px translate-y-px" />
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
    {viewerSrc && <ImageViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />}
    </div>
  );
}
