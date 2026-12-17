import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toUiMessage } from "../../chat/utils/messageMapper.js";
import {
  applySenderName,
  getContactColor,
  isValidContactId,
  makeInitials,
  normalizeContact,
  withMessages,
} from "../utils/conversationUtils.js";
import { api } from "../../../lib/api.js";

const CONTACTS_KEY = "still.contacts";
const EMPTY_SET = new Set();
const EMPTY_ERRORS = {};

function getContactsFromStorage(userId) {
  try {
    const stored = localStorage.getItem(`${CONTACTS_KEY}.${userId}`);
    const contacts = stored ? JSON.parse(stored) : [];
    return Array.isArray(contacts) ? contacts.map(normalizeContact) : [];
  } catch {
    return [];
  }
}

export default function useConversations({ user, token, authStatus }) {
  const [conversationState, setConversationState] = useState([]);
  const [conversationOwnerId, setConversationOwnerId] = useState(null);
  const [loadedUserIdState, setLoadedUserIdState] = useState(null);
  const [activeIdState, setActiveIdState] = useState("");
  const [onlineUsersState, setOnlineUsersState] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [historyLoadingIdsState, setHistoryLoadingIdsState] = useState(() => new Set());
  const [historyErrorsState, setHistoryErrorsState] = useState({});
  const [historyHasMoreState, setHistoryHasMoreState] = useState({});
  const [loadingOlderState, setLoadingOlderState] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactId, setContactId] = useState("");
  const [contactNote, setContactNote] = useState("");
  const [contactError, setContactError] = useState("");
  const [isAddingContact, setIsAddingContact] = useState(false);
  const currentUserId = user?.id && token ? String(user.id) : null;
  const currentUserIdRef = useRef(currentUserId);
  const conversationOwnerIdRef = useRef(conversationOwnerId);
  const loadRequestRef = useRef(null);
  currentUserIdRef.current = currentUserId;
  conversationOwnerIdRef.current = conversationOwnerId;

  const ownsConversationState = Boolean(currentUserId) && conversationOwnerId === currentUserId;
  const conversations = ownsConversationState ? conversationState : [];
  const activeId = ownsConversationState ? activeIdState : "";
  const activeConversation = conversations.find((conversation) => conversation.id === activeId) || null;
  const loadedUserId = ownsConversationState ? loadedUserIdState : null;
  const onlineUsers = ownsConversationState ? onlineUsersState : EMPTY_SET;
  const historyLoadingIds = ownsConversationState ? historyLoadingIdsState : EMPTY_SET;
  const historyErrors = ownsConversationState ? historyErrorsState : EMPTY_ERRORS;
  const historyHasMore = ownsConversationState ? historyHasMoreState : EMPTY_ERRORS;
  const loadingOlder = ownsConversationState && loadingOlderState;
  const isLoadingContacts = Boolean(user?.id && loadedUserId !== String(user.id));

  const visibleConversations = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return conversations
      .filter((conversation) => filter !== "online" || onlineUsers.has(conversation.id))
      .filter((conversation) => !normalizedQuery || `${conversation.name} ${conversation.id} ${conversation.preview}`.toLowerCase().includes(normalizedQuery))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.lastActivity || b.addedAt).getTime() - new Date(a.lastActivity || a.addedAt).getTime());
  }, [conversations, filter, onlineUsers, query]);
  const onlineCount = conversations.filter((conversation) => onlineUsers.has(conversation.id)).length;

  const updateConversations = useCallback((ownerId, updater) => {
    setConversationState((current) => {
      if (ownerId !== currentUserIdRef.current || ownerId !== conversationOwnerIdRef.current) return current;
      return typeof updater === "function" ? updater(current) : updater;
    });
  }, []);

  const updateOnlineUsers = useCallback((ownerId, updater) => {
    setOnlineUsersState((current) => {
      if (ownerId !== currentUserIdRef.current) return current;
      return typeof updater === "function" ? updater(current) : updater;
    });
  }, []);

  useEffect(() => {
    if (!currentUserId) {
      loadRequestRef.current = null;
      conversationOwnerIdRef.current = null;
      setConversationOwnerId(null);
      setConversationState([]);
      setLoadedUserIdState(null);
      setActiveIdState("");
      setOnlineUsersState(new Set());
      setHistoryLoadingIdsState(new Set());
      setHistoryErrorsState({});
      setHistoryHasMoreState({});
      setLoadingOlderState(false);
      setIsAddingContact(false);
      return undefined;
    }

    let cancelled = false;
    const ownerChanged = conversationOwnerIdRef.current !== currentUserId;
    conversationOwnerIdRef.current = currentUserId;
    setConversationOwnerId(currentUserId);
    setLoadedUserIdState(null);
    setHistoryErrorsState({});
    if (ownerChanged) {
      setOnlineUsersState(new Set());
      setHistoryLoadingIdsState(new Set());
      setHistoryHasMoreState({});
      setLoadingOlderState(false);
      setIsAddingContact(false);
    }

    const initialContacts = getContactsFromStorage(currentUserId);
    setConversationState(initialContacts);
    setActiveIdState((previous) => !ownerChanged && initialContacts.some((item) => item.id === previous) ? previous : "");
    if (initialContacts.length === 0) {
      loadRequestRef.current = null;
      setLoadedUserIdState(currentUserId);
      return undefined;
    }

    let loadRequest = loadRequestRef.current;
    const requestKey = `${currentUserId}:${token}`;
    if (!loadRequest || loadRequest.key !== requestKey) {
      const promise = Promise.all(initialContacts.map(async (contact) => {
        const [history, profile] = await Promise.all([
          api.messages(token, contact.id)
            .then((response) => ({ messages: (response.messages || []).map((item) => toUiMessage(item, currentUserId)), hasMore: Boolean(response.hasMore) }))
            .catch((error) => ({ messages: null, error: error.message, hasMore: false })),
          api.user(token, contact.id).then((response) => response.user).catch(() => null),
        ]);
        const nameFromMessage = history.messages?.find((message) => message.from === "them" && message.senderName)?.senderName;
        const serverName = profile?.username || nameFromMessage;
        return {
          contactId: contact.id,
          name: contact.nameSource === "auto" ? serverName : null,
          lastSeen: profile?.last_seen || null,
          messages: history.messages,
          unreadCount: history.messages ? history.messages.filter((message) => message.from === "them" && !message.read).length : 0,
          hasMore: Boolean(history.hasMore),
          error: history.error,
        };
      }));
      loadRequest = { key: requestKey, promise };
      loadRequestRef.current = loadRequest;
    }

    loadRequest.promise.then((results) => {
      if (cancelled || currentUserIdRef.current !== currentUserId) return;
      setConversationState((current) => initialContacts.map((contact) => {
        const result = results.find((item) => item.contactId === contact.id);
        const resolvedContact = {
          ...contact,
          ...(result?.name ? { name: result.name, initials: makeInitials(result.name), nameSource: "server", role: contact.role === "Added from an incoming message" ? "Contact" : contact.role } : {}),
          ...(result ? { lastSeen: result.lastSeen } : {}),
        };
        const liveMessages = current.find((item) => item.id === contact.id)?.messages || [];
        if (!result || result.messages === null) return withMessages(resolvedContact, liveMessages);
        const mergedMessages = [...result.messages, ...liveMessages];
        const unreadCount = mergedMessages.filter((message) => message.from === "them" && !message.read).length;
        return withMessages({ ...resolvedContact, unreadCount }, result.messages, liveMessages);
      }));
      setHistoryErrorsState(Object.fromEntries(results.filter((item) => item.error).map((item) => [item.contactId, item.error])));
      setHistoryHasMoreState(Object.fromEntries(results.map((item) => [item.contactId, Boolean(item.hasMore)])));
      setLoadedUserIdState(currentUserId);
    }).finally(() => {
      if (loadRequestRef.current?.promise === loadRequest.promise) loadRequestRef.current = null;
    });

    return () => { cancelled = true; };
  }, [token, user?.id]);

  useEffect(() => {
    if (!user?.id || !token || loadedUserId !== String(user.id) || authStatus !== "signed-in" || !ownsConversationState) return;
    const contactsToSave = conversations.map(({ messages, preview, time, lastActivity, ...contact }) => contact);
    localStorage.setItem(`${CONTACTS_KEY}.${user.id}`, JSON.stringify(contactsToSave));
  }, [authStatus, conversations, loadedUserId, ownsConversationState, token, user?.id]);

  const selectConversation = (conversationId) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    const hasUnread = Boolean(conversation?.unreadCount || (conversation?.messages || []).some((message) => message.from === "them" && !message.read));
    setActiveIdState(conversationId);
    return hasUnread;
  };

  const addContact = async (onContactAdded) => {
    if (!currentUserId || !token) return undefined;
    const id = contactId.trim().toLowerCase();
    if (!isValidContactId(id)) {
      setContactError("Enter a valid account UUID.");
      return undefined;
    }
    if (id === currentUserId.toLowerCase()) {
      setContactError("You can’t start a conversation with your own account.");
      return undefined;
    }
    if (conversations.some((conversation) => conversation.id === id)) {
      setContactError("That account is already in your conversations.");
      return undefined;
    }

    setContactError("");
    setIsAddingContact(true);
    let contactAdded = false;
    try {
      const { user: peer } = await api.user(token, id);
      if (currentUserIdRef.current !== currentUserId) return undefined;
      if (!peer?.username) throw new Error("The server couldn’t find a username for that account.");

      const newContact = normalizeContact({
        id,
        name: peer.username,
        nameSource: "server",
        initials: makeInitials(peer.username),
        role: contactNote.trim() || "Contact",
        color: getContactColor(conversations.length),
        addedAt: new Date().toISOString(),
      }, conversations.length);
      setConversationState((current) => currentUserIdRef.current === currentUserId && conversationOwnerIdRef.current === currentUserId
        ? [newContact, ...current]
        : current);
      contactAdded = true;
      setActiveIdState(id);
      setHistoryLoadingIdsState((current) => new Set([...current, id]));
      setContactId("");
      setContactNote("");
      onContactAdded?.();

      const response = await api.messages(token, id);
      if (currentUserIdRef.current !== currentUserId) return undefined;
      const messages = (response.messages || []).map((message) => toUiMessage(message, user.id));
      setHistoryHasMoreState((current) => ({ ...current, [id]: Boolean(response.hasMore) }));
      updateConversations(currentUserId, (current) => current.map((contact) => contact.id === id ? withMessages(contact, messages, contact.messages) : contact));
      setHistoryErrorsState((current) => { const next = { ...current }; delete next[id]; return next; });
      return undefined;
    } catch (error) {
      if (currentUserIdRef.current !== currentUserId) return undefined;
      if (!contactAdded) setContactError(error.message);
      else setHistoryErrorsState((current) => ({ ...current, [id]: error.message }));
      return contactAdded ? { historyError: error.message } : undefined;
    } finally {
      if (currentUserIdRef.current === currentUserId) {
        setHistoryLoadingIdsState((current) => { const next = new Set(current); next.delete(id); return next; });
        setIsAddingContact(false);
      }
    }
  };

  const loadOlderHistory = async (onBeforeLoad) => {
    if (!activeConversation || loadingOlder || !historyHasMore[activeConversation.id]) return undefined;
    const oldest = activeConversation.messages[0];
    if (!oldest?.createdAt) return undefined;
    const ownerId = currentUserId;
    const contactIdToLoad = activeConversation.id;
    onBeforeLoad?.();
    setLoadingOlderState(true);
    try {
      const response = await api.messages(token, contactIdToLoad, { limit: 50, before: oldest.createdAt, beforeId: oldest.id });
      if (currentUserIdRef.current !== ownerId) return undefined;
      const older = (response.messages || []).map((item) => toUiMessage(item, user.id));
      updateConversations(ownerId, (items) => items.map((contact) => contact.id === contactIdToLoad ? withMessages(contact, older, contact.messages) : contact));
      setHistoryHasMoreState((current) => ({ ...current, [contactIdToLoad]: Boolean(response.hasMore) }));
      return undefined;
    } catch (error) {
      return currentUserIdRef.current === ownerId ? error.message : undefined;
    } finally {
      if (currentUserIdRef.current === ownerId) setLoadingOlderState(false);
    }
  };

  const retryHistory = async (conversationId) => {
    if (!currentUserId || !token) return;
    const ownerId = currentUserId;
    setHistoryErrorsState((current) => { const next = { ...current }; delete next[conversationId]; return next; });
    setHistoryLoadingIdsState((current) => new Set([...current, conversationId]));
    try {
      const response = await api.messages(token, conversationId);
      if (currentUserIdRef.current !== ownerId) return;
      const messages = (response.messages || []).map((message) => toUiMessage(message, user.id));
      setHistoryHasMoreState((current) => ({ ...current, [conversationId]: Boolean(response.hasMore) }));
      updateConversations(ownerId, (current) => current.map((contact) => contact.id === conversationId
        ? withMessages(applySenderName(contact, messages), messages, contact.messages)
        : contact));
    } catch (error) {
      if (currentUserIdRef.current === ownerId) setHistoryErrorsState((current) => ({ ...current, [conversationId]: error.message }));
    } finally {
      if (currentUserIdRef.current === ownerId) {
        setHistoryLoadingIdsState((current) => { const next = new Set(current); next.delete(conversationId); return next; });
      }
    }
  };

  const renameActiveContact = () => {
    const name = contactName.trim();
    if (!name) {
      setContactError("Enter a display name.");
      return false;
    }
    if (!activeConversation) return false;
    updateConversations(currentUserId, (current) => current.map((contact) => contact.id === activeConversation.id
      ? { ...contact, name, initials: makeInitials(name), nameSource: "local" }
      : contact));
    return true;
  };

  const removeActiveConversation = () => {
    if (!activeConversation) return false;
    const removedId = activeConversation.id;
    const remaining = conversations.filter((item) => item.id !== removedId);
    updateConversations(currentUserId, remaining);
    setActiveIdState(remaining[0]?.id || "");
    setHistoryErrorsState((current) => { const next = { ...current }; delete next[removedId]; return next; });
    setHistoryHasMoreState((current) => { const next = { ...current }; delete next[removedId]; return next; });
    setHistoryLoadingIdsState((current) => { const next = new Set(current); next.delete(removedId); return next; });
    return true;
  };

  const togglePinned = (conversationId) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!conversation) return null;
    const pinned = !conversation.pinned;
    updateConversations(currentUserId, (items) => items.map((item) => item.id === conversationId ? { ...item, pinned } : item));
    return pinned;
  };

  return {
    conversations,
    activeId,
    activeConversation,
    loadedUserId,
    isLoadingContacts,
    onlineUsers,
    onlineCount,
    query,
    setQuery,
    filter,
    setFilter,
    visibleConversations,
    historyLoadingIds,
    historyErrors,
    historyHasMore,
    loadingOlder,
    contactName,
    setContactName,
    contactId,
    setContactId,
    contactNote,
    setContactNote,
    contactError,
    setContactError,
    isAddingContact,
    updateConversations,
    updateOnlineUsers,
    selectConversation,
    addContact,
    loadOlderHistory,
    retryHistory,
    renameActiveContact,
    removeActiveConversation,
    togglePinned,
  };
}
