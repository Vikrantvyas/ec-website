"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import {
    Search,
    Send,
    RefreshCw,
    MessageCircle,
    Phone,
    Check,
    CheckCheck,
    LoaderCircle,
    AlertCircle,
    ArrowLeft,
    MessageSquare,
    Wifi,
    WifiOff,
    Grid2X2,
    Mail,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import InboxBulkActions from "@/app/admin/whatsapp/InboxBulkActions";
type Contact = {
    id: string;
    name: string | null;
    phone_number: string;
    consent_status?: string | null;
};
type WhatsAppTemplate = {
    id: string;
    template_name: string;
    language_code: string;
    category: string | null;
    status: string;
    components: Array<{
        type?: string;
        text?: string;
        format?: string;
    }>;
};
type OnlineEnquiry = {
    full_name: string | null;
    whatsapp_number: string;
    education: string | null;
    english_level: string | null;
    demo_class_time: string | null;
    created_time: string;
};

type InboundMessage = {
    id: string;
    contact_id: string | null;
    phone_number: string;
    message_id: string;
    message_type: string | null;
    message_text: string | null;
    received_at: string;
};

type MessageLog = {
    id: string;
    contact_id: string | null;
    recipient_id: string | null;
    direction: string;
    message_id: string | null;
    message_type: string | null;
    message_text: string | null;
    status: string | null;
    error_message: string | null;
    event_at: string;
    is_bot_message: boolean;
    bot_is_end: boolean;
};

type ChatMessage = {
    id: string;
    direction: string;
    text: string;
    status: string;
    at: string;
    isBot: boolean;
    botIsEnd: boolean;
};
type Conversation = {
    phone: string;
    contactId: string | null;
    name: string;
    lastText: string;
    lastAt: string;
};

function normalizePhone(value: string | null | undefined) {
    return (value ?? "").replace(/\D/g, "");
}
function normalizeEnquiryPhone(value: string) {
    let phone = normalizePhone(value);

    if (phone.length === 12 && phone.startsWith("91")) {
        phone = phone.slice(2);
    }

    if (phone.length === 11 && phone.startsWith("0")) {
        phone = phone.slice(1);
    }

    return phone;
}
function formatTime(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();

    if (isToday) {
        return date.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
        });
    }

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
    });
}

function formatChatDate(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
    });
}

function getMessageText(
    text: string | null | undefined,
    type?: string | null,
) {
    if (text?.trim()) return text;

    const labels: Record<string, string> = {
        image: "📷 Image",
        video: "🎥 Video",
        audio: "🎤 Audio",
        document: "📎 Document",
        sticker: "Sticker",
        location: "📍 Location",
        contacts: "Contact",
        interactive: "Interactive message",
        button: "Button reply",
    };

    return labels[type ?? ""] ?? "Message";
}

function StatusIcon({ status }: { status: string }) {
    const value = status.toLowerCase();

    if (value === "read" || value === "played") {
        return (
            <CheckCheck
                size={15}
                className="shrink-0 text-sky-500"
                aria-label="Read"
            />
        );
    }

    if (value === "delivered") {
        return (
            <CheckCheck
                size={15}
                className="shrink-0 text-gray-500"
                aria-label="Delivered"
            />
        );
    }

    if (
        value === "failed" ||
        value === "error"
    ) {
        return (
            <AlertCircle
                size={14}
                className="shrink-0 text-red-500"
                aria-label="Failed"
            />
        );
    }

    if (value === "accepted" || value === "sent") {
        return (
            <CheckCheck
                size={15}
                className="shrink-0 text-gray-400"
                aria-label="Sent"
            />
        );
    }

    return (
        <Check
            size={14}
            className="shrink-0 text-gray-400"
            aria-label={status || "Pending"}
        />
    );
}

export default function WhatsAppInboxPage() {
    const searchParams = useSearchParams();
    const requestedPhone = searchParams.get("phone") ?? "";
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [onlineEnquiries, setOnlineEnquiries] = useState<
        Record<string, OnlineEnquiry>
    >({});
    const [formSubmittedPhones, setFormSubmittedPhones] = useState<string[]>([]);
    const [inbound, setInbound] = useState<InboundMessage[]>([]);
    const [logs, setLogs] = useState<MessageLog[]>([]);

    const [selectedChatInbound, setSelectedChatInbound] = useState<InboundMessage[]>([]);
    const [selectedChatLogs, setSelectedChatLogs] = useState<MessageLog[]>([]);
    const [chatHistoryLoading, setChatHistoryLoading] = useState(false);

    const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
    const [hasMoreInboundMessages, setHasMoreInboundMessages] = useState(false);
    const [hasMoreOutboundMessages, setHasMoreOutboundMessages] = useState(false);

    const selectedInboundOffsetRef = useRef(50);
    const selectedOutboundOffsetRef = useRef(50);
    const selectedChatRequestRef = useRef(0);

    const [conversationRows, setConversationRows] = useState<Conversation[]>([]);
    const [latestInboundAtByPhone, setLatestInboundAtByPhone] = useState<Record<string, number>>({});

    const [incomingMessagePile, setIncomingMessagePile] = useState<
        InboundMessage[]
    >([]);
    // Current page session mein dismissed notifications ko dobara show nahi karna.
    const dismissedNotificationIdsRef = useRef<Set<string>>(new Set());
    const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
    const processedUnreadIdsRef = useRef<Set<string>>(new Set());
    const [selectedPhone, setSelectedPhone] = useState("");
    const selectedPhoneRef = useRef("");
    const selectedContactIdRef = useRef<string | null>(null);
    useEffect(() => {
        selectedPhoneRef.current = selectedPhone;
    }, [selectedPhone]);
    const [hasMoreConversations, setHasMoreConversations] = useState(false);
    const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
    const conversationOffsetRef = useRef(0);
    const loadingMoreConversationsRef = useRef(false);
    const conversationPageSize = 50;

    type InboxConversationFilter =
        | "all"
        | "unread"
        | "replied"
        | "open"
        | "closed"
        | "opted_out";

    const [conversationFilter, setConversationFilter] =
        useState<InboxConversationFilter>("all");

    const conversationFilterRef = useRef<InboxConversationFilter>("all");
    const [totalConversationCount, setTotalConversationCount] = useState(0);

    const [bulkSelectedPhones, setBulkSelectedPhones] = useState<string[]>([]);
    const [campaignPhones, setCampaignPhones] = useState<string[]>([]);
    const [draft, setDraft] = useState("");

    const [messageMode, setMessageMode] = useState<"text" | "buttons" | "list" | "template">("text");
    const [approvedTemplates, setApprovedTemplates] = useState<WhatsAppTemplate[]>([]);
    const [selectedTemplateId, setSelectedTemplateId] = useState("");
    const [templateParameters, setTemplateParameters] = useState<string[]>([]);
    const [button1, setButton1] = useState("");
    const [button2, setButton2] = useState("");
    const [button3, setButton3] = useState("");
    const [listButtonText, setListButtonText] = useState("Choose an option");
    const [listRows, setListRows] = useState([
        { title: "", description: "" },
        { title: "", description: "" },
        { title: "", description: "" },
    ]);

    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [mobileChatOpen, setMobileChatOpen] = useState(false);
    const [realtimeConnected, setRealtimeConnected] = useState(false);
    const [botTemplates, setBotTemplates] = useState<
        { id: string; name: string; status: string; start_mode: string }[]
    >([]);
    const [selectedBotId, setSelectedBotId] = useState("");
    const [botLoading, setBotLoading] = useState(false);
    const [botGridOpen, setBotGridOpen] = useState(false);
    const [botGridLoading, setBotGridLoading] = useState(false);
    const [botGridLoaded, setBotGridLoaded] = useState(false);
    const [botFirstQuestions, setBotFirstQuestions] = useState<
        {
            id: string;
            name: string;
            question: string;
            buttons: string[];
            questionType: string;
            sourceTemplateId: string | null;
        }[]
    >([]);
    const [selectedGridBotId, setSelectedGridBotId] = useState("");
    const [startBotAfterGrid, setStartBotAfterGrid] = useState(false);
    const startBotButtonRef = useRef<HTMLButtonElement>(null);
    const [activeBotPhones, setActiveBotPhones] = useState<string[]>([]);
    const [endingBot, setEndingBot] = useState(false);
    const [notificationsEnabled, setNotificationsEnabled] = useState(false);
    const previousInboundIdsRef = useRef<Set<string>>(new Set());
    const inboxInitializedRef = useRef(false);
    const loadInboxInFlightRef = useRef(false);
    const audioContextRef = useRef<AudioContext | null>(null);

    useEffect(() => {
        const unlockAudio = () => {
            if (audioContextRef.current) {
                if (audioContextRef.current.state === "suspended") {
                    void audioContextRef.current.resume();
                }
                return;
            }

            const AudioContextClass =
                window.AudioContext ||
                (window as typeof window & {
                    webkitAudioContext?: typeof AudioContext;
                }).webkitAudioContext;

            if (!AudioContextClass) return;

            const audio = new AudioContextClass();
            audioContextRef.current = audio;

            if (audio.state === "suspended") {
                void audio.resume();
            }
        };

        window.addEventListener("pointerdown", unlockAudio);
        window.addEventListener("keydown", unlockAudio);

        return () => {
            window.removeEventListener("pointerdown", unlockAudio);
            window.removeEventListener("keydown", unlockAudio);
        };
    }, []);
    useEffect(() => {
        if (!botGridOpen) return;

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                setBotGridOpen(false);
            }
        };

        window.addEventListener("keydown", handleEscape);

        return () => {
            window.removeEventListener("keydown", handleEscape);
        };
    }, [botGridOpen]);

    // Escape key se pending WhatsApp notifications dismiss karein.
    useEffect(() => {
        if (incomingMessagePile.length === 0) return;

        const handleNotificationEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                void clearIncomingNotifications();
            }
        };

        window.addEventListener("keydown", handleNotificationEscape);

        return () => {
            window.removeEventListener("keydown", handleNotificationEscape);
        };
    }, [incomingMessagePile]);

    function playNotificationSound() {
        const audio = audioContextRef.current;
        if (!audio) return;

        void (async () => {
            try {
                if (audio.state === "suspended") {
                    await audio.resume();
                }

                const now = audio.currentTime;

                [1046, 1397].forEach((frequency, index) => {
                    const start = now + index * 0.16;
                    const oscillator = audio.createOscillator();
                    const gain = audio.createGain();

                    oscillator.type = "triangle";
                    oscillator.frequency.value = frequency;

                    gain.gain.setValueAtTime(0.001, start);
                    gain.gain.linearRampToValueAtTime(0.5, start + 0.015);
                    gain.gain.setValueAtTime(0.5, start + 0.12);
                    gain.gain.linearRampToValueAtTime(0.001, start + 0.32);

                    oscillator.connect(gain);
                    gain.connect(audio.destination);

                    oscillator.start(start);
                    oscillator.stop(start + 0.33);
                });
            } catch (error) {
                console.error("Notification sound failed:", error);
            }
        })();
    }

    async function enableInboxNotifications(sendTestNotification = true) {
        try {
            setError("");
            setNotice("");

            if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
                if (sendTestNotification) setError("Is browser mein Web Push supported nahi hai.");
                return;
            }

            if (!("Notification" in window) || Notification.permission !== "granted") {
                if (sendTestNotification) setError("Browser notification permission granted nahi hai.");
                return;
            }

            const { data: sessionData, error: sessionError } =
                await supabase.auth.getSession();

            const accessToken = sessionData.session?.access_token;

            if (sessionError || !accessToken) {
                if (sendTestNotification) setError("Login session nahi mila. Dobara login karein.");
                return;
            }

            const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

            if (!vapidPublicKey) {
                if (sendTestNotification) setError("VAPID public key .env.local mein nahi mili.");
                return;
            }

            const registration = await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;

            const base64Key = vapidPublicKey
                .replace(/-/g, "+")
                .replace(/_/g, "/");

            const paddedKey = base64Key.padEnd(
                base64Key.length + ((4 - (base64Key.length % 4)) % 4),
                "="
            );

            const applicationServerKey = Uint8Array.from(
                atob(paddedKey),
                (character) => character.charCodeAt(0)
            );

            let subscription = await registration.pushManager.getSubscription();

            if (!subscription) {
                subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey,
                });
            }

            const saveResponse = await fetch("/api/push", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    subscription: subscription.toJSON(),
                }),
            });

            const saveResult = await saveResponse.json();

            if (!saveResponse.ok || !saveResult.success) {
                throw new Error(saveResult.message || "Push subscription save nahi hui.");
            }

            setNotificationsEnabled(true);

            // Automatic sync mein test notification nahi bhejni.
            if (!sendTestNotification) {
                return;
            }

            const testResponse = await fetch("/api/push/test", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            });

            const testResult = await testResponse.json();

            if (!testResponse.ok || !testResult.success) {
                throw new Error(
                    "Subscription save ho gayi, lekin test notification fail hui: " +
                    (testResult.message || "Unknown error")
                );
            }

            setNotice("Test push notification bhej di gayi. Browser/Android par check karein.");
        } catch (err) {
            console.error("Inbox push subscription sync failed:", err);

            if (sendTestNotification) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Push notifications enable nahi ho sake."
                );
            }
        }
    }

    // Production website par granted permission ki subscription automatically sync karein.
    useEffect(() => {
        if (typeof window === "undefined") return;

        const hostname = window.location.hostname;

        if (
            hostname !== "ecindore.com" &&
            hostname !== "www.ecindore.com"
        ) {
            return;
        }

        if (
            !("Notification" in window) ||
            Notification.permission !== "granted"
        ) {
            return;
        }

        void enableInboxNotifications(false);

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const selectedBotActive = activeBotPhones.includes(
        normalizePhone(selectedPhone)
    );
    async function openBotGrid() {
        setBotGridOpen(true);
        setSelectedGridBotId(selectedBotId);
        setError("");

        // पहले से load data दोबारा fetch नहीं होगा।
        if (botGridLoaded) return;

        setBotGridLoading(true);

        try {
            const { data, error } = await supabase
                .from("whatsapp_bot_templates")
                .select("id, name, flow, source_template_id")
                .eq("status", "active")
                .order("name");

            if (error) throw error;

            const questions = (data ?? []).map((bot) => {
                const nodes = Array.isArray(bot.flow?.nodes)
                    ? bot.flow.nodes
                    : [];

                const firstNode = nodes[0];
                const questionType = String(firstNode?.type ?? "text");

                let buttons: string[] = [];

                if (
                    questionType === "buttons" ||
                    questionType === "list"
                ) {
                    buttons = Array.isArray(firstNode?.options)
                        ? firstNode.options
                            .map((option: { title?: string }) =>
                                String(option.title ?? "").trim()
                            )
                            .filter(Boolean)
                        : [];
                } else if (questionType === "url_button") {
                    const buttonText = String(
                        firstNode?.urlButtonText ?? ""
                    ).trim();

                    if (buttonText) buttons = [buttonText];
                }

                return {
                    id: bot.id,
                    name: bot.name,
                    question: String(firstNode?.question ?? "").trim(),
                    buttons,
                    questionType,
                    sourceTemplateId: bot.source_template_id ?? null,
                };
            });

            setBotFirstQuestions(questions);
            setBotGridLoaded(true);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Bot questions load nahi hue."
            );
            setBotGridOpen(false);
        } finally {
            setBotGridLoading(false);
        }
    }

    useEffect(() => {
        if (!startBotAfterGrid || !selectedBotId) return;

        setStartBotAfterGrid(false);

        // Existing Start Bot handler hi execute hoga.
        startBotButtonRef.current?.click();
    }, [startBotAfterGrid, selectedBotId]);
    const loadConversationPage = useCallback(
        async (
            reset = false,
            limit = conversationPageSize,
            filter = conversationFilterRef.current
        ) => {
            if (loadingMoreConversationsRef.current) return;

            loadingMoreConversationsRef.current = true;
            setLoadingMoreConversations(true);

            const offset = reset ? 0 : conversationOffsetRef.current;

            try {
                const { data, error } = await supabase.rpc(
                    "get_whatsapp_inbox_conversations_filtered",
                    {
                        p_filter: filter,
                        p_limit: limit,
                        p_offset: offset,
                    }
                );

                if (error) throw error;

                const rows = (data ?? []) as {
                    contact_id: string;
                    phone_number: string;
                    contact_name: string | null;
                    consent_status: string | null;
                    last_text: string | null;
                    last_message_type: string | null;
                    last_at: string;
                    total_count: number;
                }[];

                const mappedRows: Conversation[] = rows.map((item) => ({
                    phone: item.phone_number,
                    contactId: item.contact_id,
                    name: item.contact_name?.trim() || item.phone_number,
                    lastText: getMessageText(
                        item.last_text,
                        item.last_message_type
                    ),
                    lastAt: item.last_at,
                }));
                if (reset) {
                    setTotalConversationCount(
                        filter === "all"
                            ? 0
                            : Number(rows[0]?.total_count ?? 0)
                    );
                }
                const contactIds = [
                    ...new Set(rows.map((item) => item.contact_id).filter(Boolean)),
                ];

                let latestInboundRows: {
                    phone_number: string;
                    received_at: string;
                }[] = [];

                if (contactIds.length > 0) {
                    const {
                        data: latestInboundData,
                        error: latestInboundError,
                    } = await supabase.rpc(
                        "get_whatsapp_inbox_latest_inbound",
                        { p_contact_ids: contactIds }
                    );

                    if (latestInboundError) throw latestInboundError;

                    latestInboundRows = (latestInboundData ?? []) as {
                        phone_number: string;
                        received_at: string;
                    }[];
                }

                // Newly loaded 50 conversations ka supporting data load karein.
                const pagePhones = [
                    ...new Set(rows.map((item) => item.phone_number).filter(Boolean)),
                ];

                const [
                    pageContactsResult,
                    pageInboundResult,
                    pageLogsResult,
                    pageStatusesResult,
                ] = await Promise.all([
                    supabase
                        .from("whatsapp_contacts")
                        .select("id,name,phone_number,consent_status")
                        .in("id", contactIds),

                    (async () => {
                        const allRows: InboundMessage[] = [];
                        const pageSize = 1000;

                        if (contactIds.length === 0) {
                            return { data: allRows, error: null };
                        }

                        for (let from = 0; ; from += pageSize) {
                            const { data, error } = await supabase
                                .from("whatsapp_inbound_messages")
                                .select(
                                    "id,contact_id,phone_number,message_id,message_type,message_text,received_at"
                                )
                                .in("contact_id", contactIds)
                                .order("received_at", { ascending: false })
                                .range(from, from + pageSize - 1);

                            if (error) return { data: null, error };

                            const page = (data ?? []) as InboundMessage[];
                            allRows.push(...page);

                            if (page.length < pageSize) break;
                        }

                        return { data: allRows, error: null };
                    })(),

                    (async () => {
                        const allRows: MessageLog[] = [];
                        const pageSize = 1000;

                        if (contactIds.length === 0) {
                            return { data: allRows, error: null };
                        }

                        for (let from = 0; ; from += pageSize) {
                            const { data, error } = await supabase
                                .from("whatsapp_message_logs")
                                .select(
                                    "id,contact_id,recipient_id,direction,message_id,message_type,message_text,status,error_message,event_at,is_bot_message,bot_is_end"
                                )
                                .in("contact_id", contactIds)
                                .order("event_at", { ascending: false })
                                .range(from, from + pageSize - 1);

                            if (error) return { data: null, error };

                            const page = (data ?? []) as MessageLog[];
                            allRows.push(...page);

                            if (page.length < pageSize) break;
                        }

                        return { data: allRows, error: null };
                    })(),

                    pagePhones.length > 0
                        ? supabase
                            .from("whatsapp_inbox_message_status")
                            .select(
                                "inbound_message_id,phone_number,is_read,notification_dismissed"
                            )
                            .in("phone_number", pagePhones)
                        : Promise.resolve({ data: [], error: null }),
                ]);

                if (pageContactsResult.error) throw pageContactsResult.error;
                if (pageInboundResult.error) throw pageInboundResult.error;
                if (pageLogsResult.error) throw pageLogsResult.error;
                if (pageStatusesResult.error) throw pageStatusesResult.error;

                const pageContacts = (pageContactsResult.data ?? []) as Contact[];
                const pageInbound = (pageInboundResult.data ?? []) as InboundMessage[];
                const pageLogs = (pageLogsResult.data ?? []) as MessageLog[];
                const pageStatuses = pageStatusesResult.data ?? [];

                // Existing data ko preserve karte hue new records merge karein.
                setContacts((current) => [
                    ...new Map(
                        [...current, ...pageContacts].map((item) => [item.id, item])
                    ).values(),
                ]);

                setInbound((current) => [
                    ...new Map(
                        [...current, ...pageInbound].map((item) => [item.id, item])
                    ).values(),
                ]);

                setLogs((current) => [
                    ...new Map(
                        [...current, ...pageLogs].map((item) => [item.id, item])
                    ).values(),
                ]);

                // Sirf newly loaded contacts ke unread counts update karein.
                const pagePhoneKeys = new Set(pagePhones.map(normalizePhone));
                const pageUnreadCounts: Record<string, number> = {};

                for (const status of pageStatuses) {
                    if (status.is_read) continue;

                    const phoneKey = normalizePhone(status.phone_number);

                    if (
                        !phoneKey ||
                        phoneKey === normalizePhone(selectedPhoneRef.current)
                    ) continue;

                    pageUnreadCounts[phoneKey] =
                        (pageUnreadCounts[phoneKey] ?? 0) + 1;
                }

                setUnreadCounts((current) => {
                    const next = { ...current };

                    for (const phoneKey of pagePhoneKeys) {
                        delete next[phoneKey];
                    }

                    return { ...next, ...pageUnreadCounts };
                });

                // Newly loaded unread messages ki notifications merge karein.
                const pageInboundById = new Map(
                    pageInbound.map((message) => [message.id, message])
                );

                const pagePendingNotifications = pageStatuses
                    .filter(
                        (status) =>
                            !status.is_read &&
                            !status.notification_dismissed &&
                            normalizePhone(status.phone_number) !==
                            normalizePhone(selectedPhoneRef.current) &&
                            !dismissedNotificationIdsRef.current.has(
                                status.inbound_message_id
                            )
                    )
                    .map((status) =>
                        pageInboundById.get(status.inbound_message_id)
                    )
                    .filter(
                        (message): message is InboundMessage => Boolean(message)
                    );

                setIncomingMessagePile((current) => [
                    ...new Map(
                        [...current, ...pagePendingNotifications].map(
                            (message) => [message.id, message]
                        )
                    ).values(),
                ]);

                setLatestInboundAtByPhone((current) => {
                    const next = reset ? {} : { ...current };

                    for (const item of latestInboundRows) {
                        const phoneKey = normalizePhone(item.phone_number);
                        const timestamp = new Date(item.received_at).getTime();

                        if (phoneKey && Number.isFinite(timestamp)) {
                            next[phoneKey] = timestamp;
                        }
                    }

                    return next;
                });
                setConversationRows((current) =>
                    reset ? mappedRows : [...current, ...mappedRows]
                );

                conversationOffsetRef.current = offset + rows.length;
                setHasMoreConversations(rows.length === limit);
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Conversations load nahi hui."
                );
            } finally {
                loadingMoreConversationsRef.current = false;
                setLoadingMoreConversations(false);
            }
        },
        []
    );

    const loadSelectedChatHistory = useCallback(
        async (phone: string) => {
            const phoneKey = normalizePhone(phone);
            const requestId = ++selectedChatRequestRef.current;

            if (!phoneKey) {
                setSelectedChatInbound([]);
                setSelectedChatLogs([]);
                return;
            }

            const contact = contacts.find(
                (item) => normalizePhone(item.phone_number) === phoneKey
            );

            const conversation = conversationRows.find(
                (item) => normalizePhone(item.phone) === phoneKey
            );

            const contactId = contact?.id ?? conversation?.contactId ?? null;

            if (!contactId) {
                setSelectedChatInbound([]);
                setSelectedChatLogs([]);
                setChatHistoryLoading(false);
                setError("Is chat ka Contact ID nahi mila.");
                return;
            }

            setChatHistoryLoading(true);

            try {
                const [inboundResult, logsResult] = await Promise.all([
                    supabase
                        .from("whatsapp_inbound_messages")
                        .select(
                            "id,contact_id,phone_number,message_id,message_type,message_text,received_at"
                        )
                        .eq("contact_id", contactId)
                        .order("received_at", { ascending: false })
                        .limit(50),
                    supabase
                        .from("whatsapp_message_logs")
                        .select(
                            "id,contact_id,recipient_id,direction,message_id,message_type,message_text,status,error_message,event_at,is_bot_message,bot_is_end"
                        )
                        .eq("contact_id", contactId)
                        .eq("direction", "outbound")
                        .order("event_at", { ascending: false })
                        .limit(50),
                ]);

                if (requestId !== selectedChatRequestRef.current) return;

                if (inboundResult.error) throw inboundResult.error;
                if (logsResult.error) throw logsResult.error;

                const inboundPage = (inboundResult.data ?? []) as InboundMessage[];
                const outboundPage = (logsResult.data ?? []) as MessageLog[];

                setSelectedChatInbound(inboundPage);
                setSelectedChatLogs(outboundPage);

                selectedInboundOffsetRef.current = inboundPage.length;
                selectedOutboundOffsetRef.current = outboundPage.length;

                setHasMoreInboundMessages(inboundPage.length === 50);
                setHasMoreOutboundMessages(outboundPage.length === 50);
            } catch (err) {
                if (requestId === selectedChatRequestRef.current) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Chat history load nahi hui."
                    );
                }
            } finally {
                if (requestId === selectedChatRequestRef.current) {
                    setChatHistoryLoading(false);
                }
            }
        },
        [contacts, conversationRows]
    );
    const loadOlderSelectedChatMessages = useCallback(async () => {
        if (loadingOlderMessages || !selectedPhone) return;

        const phoneKey = normalizePhone(selectedPhone);

        const contact = contacts.find(
            (item) => normalizePhone(item.phone_number) === phoneKey
        );

        const conversation = conversationRows.find(
            (item) => normalizePhone(item.phone) === phoneKey
        );

        const contactId = contact?.id ?? conversation?.contactId ?? null;

        if (!contactId) {
            setError("Is chat ka Contact ID nahi mila.");
            return;
        }

        setLoadingOlderMessages(true);
        setError("");

        try {
            const inboundOffset = selectedInboundOffsetRef.current;
            const outboundOffset = selectedOutboundOffsetRef.current;

            const [inboundResult, outboundResult] = await Promise.all([
                hasMoreInboundMessages
                    ? supabase
                        .from("whatsapp_inbound_messages")
                        .select(
                            "id,contact_id,phone_number,message_id,message_type,message_text,received_at"
                        )
                        .eq("contact_id", contactId)
                        .order("received_at", { ascending: false })
                        .range(inboundOffset, inboundOffset + 49)
                    : Promise.resolve({ data: [], error: null }),

                hasMoreOutboundMessages
                    ? supabase
                        .from("whatsapp_message_logs")
                        .select(
                            "id,contact_id,recipient_id,direction,message_id,message_type,message_text,status,error_message,event_at,is_bot_message,bot_is_end"
                        )
                        .eq("contact_id", contactId)
                        .eq("direction", "outbound")
                        .order("event_at", { ascending: false })
                        .range(outboundOffset, outboundOffset + 49)
                    : Promise.resolve({ data: [], error: null }),
            ]);

            if (inboundResult.error) throw inboundResult.error;
            if (outboundResult.error) throw outboundResult.error;

            const olderInbound = (inboundResult.data ?? []) as InboundMessage[];
            const olderOutbound = (outboundResult.data ?? []) as MessageLog[];

            setSelectedChatInbound((current) => {
                const existingIds = new Set(current.map((item) => item.id));
                return [
                    ...current,
                    ...olderInbound.filter((item) => !existingIds.has(item.id)),
                ];
            });

            setSelectedChatLogs((current) => {
                const existingIds = new Set(current.map((item) => item.id));
                return [
                    ...current,
                    ...olderOutbound.filter((item) => !existingIds.has(item.id)),
                ];
            });

            selectedInboundOffsetRef.current += olderInbound.length;
            selectedOutboundOffsetRef.current += olderOutbound.length;

            setHasMoreInboundMessages(olderInbound.length === 50);
            setHasMoreOutboundMessages(olderOutbound.length === 50);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Older messages load nahi hue."
            );
        } finally {
            setLoadingOlderMessages(false);
        }
    }, [
        selectedPhone,
        contacts,
        conversationRows,
        hasMoreInboundMessages,
        hasMoreOutboundMessages,
        loadingOlderMessages,
    ]);
    const loadInbox = useCallback(async (showLoader = false) => {
        if (loadInboxInFlightRef.current) return;

        loadInboxInFlightRef.current = true;

        if (showLoader) setLoading(true);

        try {
            const { data: conversationData, error: conversationError } =
                await supabase.rpc("get_whatsapp_inbox_conversations_filtered", {
                    p_filter: conversationFilterRef.current,
                    p_limit: 50,
                    p_offset: 0,
                });

            if (conversationError) throw conversationError;

            const contactIds = [
                ...new Set(
                    (conversationData ?? [])
                        .map((item: { contact_id: string }) => item.contact_id)
                        .filter(Boolean)
                ),
            ];

            const conversationPhones = [
                ...new Set(
                    (conversationData ?? [])
                        .map((item: { phone_number: string }) => item.phone_number)
                        .filter(Boolean)
                ),
            ];

            const [
                contactsResult,
                inboundResult,
                logsResult,
                botSessionsResult,
                formSubmittedResult,
                inboxStatusResult,
            ] = await Promise.all([
                // Current 50 conversations ke contacts
                (async () => {
                    if (contactIds.length === 0) {
                        return { data: [] as Contact[], error: null };
                    }

                    const { data, error } = await supabase
                        .from("whatsapp_contacts")
                        .select("id,name,phone_number,consent_status")
                        .in("id", contactIds);

                    return {
                        data: (data ?? []) as Contact[],
                        error,
                    };
                })(),

                // Current 50 conversations ke inbound messages
                (async () => {
                    if (contactIds.length === 0) {
                        return { data: [] as InboundMessage[], error: null };
                    }

                    const pageSize = 1000;
                    const allInbound: InboundMessage[] = [];

                    for (let from = 0; ; from += pageSize) {
                        const { data, error } = await supabase
                            .from("whatsapp_inbound_messages")
                            .select(
                                "id,contact_id,phone_number,message_id,message_type,message_text,received_at"
                            )
                            .in("contact_id", contactIds)
                            .order("received_at", { ascending: false })
                            .range(from, from + pageSize - 1);

                        if (error) return { data: null, error };

                        const page = (data ?? []) as InboundMessage[];
                        allInbound.push(...page);

                        if (page.length < pageSize) break;
                    }

                    return { data: allInbound, error: null };
                })(),

                // Current 50 conversations ke outbound logs
                (async () => {
                    if (contactIds.length === 0) {
                        return { data: [] as MessageLog[], error: null };
                    }

                    const pageSize = 1000;
                    const allLogs: MessageLog[] = [];

                    for (let from = 0; ; from += pageSize) {
                        const { data, error } = await supabase
                            .from("whatsapp_message_logs")
                            .select(
                                "id,contact_id,recipient_id,direction,message_id,message_type,message_text,status,error_message,event_at,is_bot_message,bot_is_end"
                            )
                            .in("contact_id", contactIds)
                            .order("event_at", { ascending: false })
                            .range(from, from + pageSize - 1);

                        if (error) return { data: null, error };

                        const page = (data ?? []) as MessageLog[];
                        allLogs.push(...page);

                        if (page.length < pageSize) break;
                    }

                    return { data: allLogs, error: null };
                })(),

                // Active bot sessions
                supabase
                    .from("whatsapp_bot_sessions")
                    .select("phone_number")
                    .eq("status", "active"),

                // Submitted form followups
                supabase
                    .from("whatsapp_form_followups")
                    .select("phone_number,lead_id,status,submitted_at")
                    .eq("status", "submitted")
                    .order("submitted_at", { ascending: false }),

                // Only current 50 conversations ke inbox statuses
                (async () => {
                    if (conversationPhones.length === 0) {
                        return { data: [], error: null };
                    }

                    const { data, error } = await supabase
                        .from("whatsapp_inbox_message_status")
                        .select(
                            "inbound_message_id,phone_number,is_read,notification_dismissed"
                        )
                        .in("phone_number", conversationPhones);

                    return {
                        data: data ?? [],
                        error,
                    };
                })(),
            ]);
            if (contactsResult.error) throw contactsResult.error;
            if (inboundResult.error) throw inboundResult.error;
            if (logsResult.error) throw logsResult.error;
            if (botSessionsResult.error) throw botSessionsResult.error;
            if (formSubmittedResult.error) throw formSubmittedResult.error;
            if (inboxStatusResult.error) throw inboxStatusResult.error;
            const nextContacts = (contactsResult.data ?? []) as Contact[];
            const submittedFollowups = (formSubmittedResult.data ?? []) as {
                phone_number: string;
                lead_id: string | null;
                status: string;
                submitted_at: string | null;
            }[];



            const leadIds = [
                ...new Set(
                    submittedFollowups
                        .map((item) => item.lead_id)
                        .filter((id): id is string => Boolean(id))
                ),
            ];

            const enquiryMap: Record<string, OnlineEnquiry> = {};

            if (leadIds.length > 0) {
                const { data: linkedLeads, error: linkedLeadsError } =
                    await supabase
                        .from("meta_leads")
                        .select(
                            "id,full_name,whatsapp_number,education,english_level,demo_class_time,created_time"
                        )
                        .in("id", leadIds);

                if (linkedLeadsError) throw linkedLeadsError;

                const leadsById = new Map(
                    (linkedLeads ?? []).map((lead) => [lead.id, lead])
                );

                for (const followup of submittedFollowups) {
                    const phone = normalizeEnquiryPhone(followup.phone_number);

                    if (!phone || !followup.lead_id || enquiryMap[phone]) {
                        continue;
                    }

                    const lead = leadsById.get(followup.lead_id);

                    if (!lead) continue;

                    enquiryMap[phone] = {
                        full_name: lead.full_name,
                        whatsapp_number: lead.whatsapp_number,
                        education: lead.education,
                        english_level: lead.english_level,
                        demo_class_time: lead.demo_class_time,
                        created_time: lead.created_time,
                    };
                }
            }

            const { data: sameNumberLeads, error: sameNumberLeadsError } =
                await supabase
                    .from("meta_leads")
                    .select(
                        "full_name,whatsapp_number,education,english_level,demo_class_time,created_time"
                    )
                    .order("created_time", { ascending: false })
                    .limit(2000);

            if (sameNumberLeadsError) throw sameNumberLeadsError;

            const sameNumberPhones: string[] = [];

            for (const lead of sameNumberLeads ?? []) {
                const phone = normalizeEnquiryPhone(lead.whatsapp_number);

                if (!phone) continue;

                sameNumberPhones.push(phone);

                if (!enquiryMap[phone]) {
                    enquiryMap[phone] = {
                        full_name: lead.full_name,
                        whatsapp_number: lead.whatsapp_number,
                        education: lead.education,
                        english_level: lead.english_level,
                        demo_class_time: lead.demo_class_time,
                        created_time: lead.created_time,
                    };
                }
            }
            setOnlineEnquiries(enquiryMap);

            const submittedPhones = submittedFollowups
                .map((item) => normalizeEnquiryPhone(item.phone_number))
                .filter(Boolean);

            setFormSubmittedPhones([
                ...new Set([
                    ...submittedPhones,
                    ...sameNumberPhones,
                ]),
            ]);
            setActiveBotPhones([
                ...new Set(
                    (botSessionsResult.data ?? []).map((session) =>
                        normalizePhone(session.phone_number)
                    )
                ),
            ]);


            const nextInbound = (inboundResult.data ?? []) as InboundMessage[];

            const inboxStatuses = inboxStatusResult.data ?? [];

            const inboundById = new Map(
                nextInbound.map((message) => [message.id, message])
            );

            // Database se unread counts prepare karein.
            const unreadByPhone: Record<string, number> = {};

            inboxStatuses.forEach((status) => {
                if (status.is_read) return;

                const phoneKey = normalizePhone(status.phone_number);

                if (!phoneKey) return;

                // Jo conversation abhi open hai, use unread count mein na jodein.
                if (phoneKey === normalizePhone(selectedPhoneRef.current)) return;

                unreadByPhone[phoneKey] = (unreadByPhone[phoneKey] ?? 0) + 1;
            });

            setUnreadCounts(unreadByPhone);

            // Database se pending notification messages prepare karein.
            // Sirf unread messages notification window mein dikhayein.
            const pendingNotifications = inboxStatuses
                .filter(
                    (status) =>
                        !status.is_read &&
                        normalizePhone(status.phone_number) !==
                        normalizePhone(selectedPhoneRef.current) &&
                        !dismissedNotificationIdsRef.current.has(
                            status.inbound_message_id
                        )
                )
                .map((status) => inboundById.get(status.inbound_message_id))
                .filter((message): message is InboundMessage => Boolean(message));

            setIncomingMessagePile((current) => [
                ...new Map(
                    [...current, ...pendingNotifications].map(
                        (message) => [message.id, message]
                    )
                ).values(),
            ]);

            // Naye inbound message par notification sound.
            const currentIds = new Set(nextInbound.map((message) => message.id));

            if (inboxInitializedRef.current) {
                const previousIds = previousInboundIdsRef.current;

                const newlyArrivedMessages = nextInbound.filter(
                    (message) => !previousIds.has(message.id)
                );

                if (newlyArrivedMessages.length > 0) {
                    const pendingIds = new Set(
                        inboxStatuses
                            .filter((status) => !status.notification_dismissed)
                            .map((status) => status.inbound_message_id)
                    );

                    const hasNewPendingMessage = newlyArrivedMessages.some(
                        (message) => pendingIds.has(message.id)
                    );

                    if (hasNewPendingMessage) {
                        playNotificationSound();
                    }
                }
            }

            previousInboundIdsRef.current = currentIds;
            inboxInitializedRef.current = true;

            const nextLogs = (logsResult.data ?? []) as MessageLog[];


            setContacts(nextContacts);
            setInbound(nextInbound);
            setLogs(nextLogs);
            await loadConversationPage(true);
            setError("");

            const availablePhones = [
                ...nextContacts.map((item) => item.phone_number),
                ...nextInbound.map((item) => item.phone_number),
            ];

            const uniquePhones = [
                ...new Map(
                    availablePhones
                        .filter(Boolean)
                        .map((phone) => [normalizePhone(phone), phone]),
                ).values(),
            ];

            setSelectedPhone((current) => {
                if (
                    current &&
                    uniquePhones.some(
                        (phone) =>
                            normalizePhone(phone) === normalizePhone(current),
                    )
                ) {
                    return current;
                }

                const firstInbound = nextInbound[0]?.phone_number;

                return firstInbound ?? uniquePhones[0] ?? "";
            });
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Inbox load failed.",
            );
        } finally {
            loadInboxInFlightRef.current = false;

            if (showLoader) setLoading(false);
        }
    }, [loadConversationPage]);


    // Initial load + direct Realtime message updates.
    useEffect(() => {
        let active = true;
        let refreshTimer: ReturnType<typeof setTimeout> | null = null;

        const scheduleInboxRefresh = () => {
            if (!active) return;

            if (refreshTimer) {
                clearTimeout(refreshTimer);
            }

            refreshTimer = setTimeout(() => {
                refreshTimer = null;

                if (!active) return;

                if (loadInboxInFlightRef.current) {
                    scheduleInboxRefresh();
                    return;
                }

                void loadInbox(false);
            }, 600);
        };
        let conversationRefreshTimer: ReturnType<typeof setTimeout> | null = null;

        const scheduleConversationRefresh = () => {
            if (!active) return;

            if (conversationRefreshTimer) {
                clearTimeout(conversationRefreshTimer);
            }

            conversationRefreshTimer = setTimeout(() => {
                conversationRefreshTimer = null;

                if (!active) return;

                void loadConversationPage(
                    true,
                    Math.max(conversationOffsetRef.current, conversationPageSize),
                    conversationFilterRef.current
                );
            }, 300);
        };
        void loadInbox(true);

        const channel = supabase
            .channel("whatsapp-inbox-live")
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "whatsapp_inbound_messages",
                },
                (payload) => {
                    console.log(
                        "[INBOUND REALTIME EVENT]:",
                        payload.eventType,
                        payload
                    );

                    if (!active) return;

                    if (payload.eventType === "DELETE") {
                        const deletedId = String(payload.old.id ?? "");

                        if (deletedId) {
                            setInbound((current) =>
                                current.filter((message) => message.id !== deletedId)
                            );
                        }

                        return;
                    }

                    const message = payload.new as InboundMessage;

                    if (!message?.id) return;

                    setInbound((current) => {
                        const exists = current.some(
                            (item) => item.id === message.id
                        );

                        if (exists) {
                            return current.map((item) =>
                                item.id === message.id ? message : item
                            );
                        }

                        return [message, ...current];
                    });
                    if (
                        normalizePhone(message.phone_number) ===
                        normalizePhone(selectedPhoneRef.current)
                    ) {
                        setSelectedChatInbound((current) => {
                            const exists = current.some(
                                (item) => item.id === message.id
                            );

                            if (exists) {
                                return current.map((item) =>
                                    item.id === message.id ? message : item
                                );
                            }

                            return [message, ...current];
                        });

                        void supabase
                            .from("whatsapp_inbox_message_status")
                            .update({ is_read: true })
                            .eq("inbound_message_id", message.id);
                    }
                    // New inbound message ke baad unread counts
                    // aur notification status database se refresh karein.
                    scheduleInboxRefresh();

                    // Conversation list ko bhi refresh karein.
                    scheduleConversationRefresh();
                },
            )
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "whatsapp_message_logs",
                },
                (payload) => {
                    console.log(
                        "[OUTBOUND REALTIME EVENT]:",
                        payload.eventType,
                        payload
                    );

                    if (!active) return;

                    if (payload.eventType === "DELETE") {
                        const deletedId = String(payload.old.id ?? "");

                        if (deletedId) {
                            setLogs((current) =>
                                current.filter((message) => message.id !== deletedId)
                            );
                        }

                        return;
                    }

                    const message = payload.new as MessageLog;

                    if (!message?.id) return;

                    setLogs((current) => {
                        const exists = current.some(
                            (item) => item.id === message.id
                        );

                        if (exists) {
                            return current.map((item) =>
                                item.id === message.id ? message : item
                            );
                        }

                        return [message, ...current];
                    });
                    if (
                        message.direction === "outbound" &&
                        message.contact_id &&
                        message.contact_id === selectedContactIdRef.current
                    ) {
                        setSelectedChatLogs((current) => {
                            const exists = current.some(
                                (item) => item.id === message.id
                            );

                            if (exists) {
                                return current.map((item) =>
                                    item.id === message.id ? message : item
                                );
                            }

                            return [message, ...current];
                        });
                    }
                    scheduleConversationRefresh();
                },
            )

            .subscribe((status) => {
                console.log("[WHATSAPP REALTIME STATUS]:", status);

                if (!active) return;

                setRealtimeConnected(status === "SUBSCRIBED");
            });



        return () => {
            active = false;

            if (refreshTimer) {
                clearTimeout(refreshTimer);
            }

            if (conversationRefreshTimer) {
                clearTimeout(conversationRefreshTimer);
            }

            void supabase.removeChannel(channel);
        };
    }, [loadInbox]);

    useEffect(() => {
        async function loadApprovedTemplates() {
            const { data, error } = await supabase
                .from("whatsapp_templates")
                .select("id, template_name, language_code, category, status, components")
                .order("template_name");

            if (error) {
                console.error("Approved WhatsApp templates load failed:", error.message);
                setError("Approved templates load nahi hue: " + error.message);
                return;
            }

            const templates = (data ?? []) as WhatsAppTemplate[];

            setApprovedTemplates(
                templates.filter((template) =>
                    ["active", "approved"].includes(template.status?.toLowerCase() ?? "")
                )
            );
        }

        void loadApprovedTemplates();
    }, []);
    useEffect(() => {
        async function loadBotTemplates() {
            const { data, error } = await supabase
                .from("whatsapp_bot_templates")
                .select("id, name, status, start_mode")
                .eq("status", "active")
                .order("name");

            if (error) {
                console.error("Failed to load bot templates:", error.message);
                setError("Bot templates load nahi hue: " + error.message);
                return;
            }

            setBotTemplates(data ?? []);
        }

        void loadBotTemplates();
    }, []);
    useEffect(() => {
        if (searchParams.get("source") !== "bot-analysis") return;

        try {
            const savedPhones = sessionStorage.getItem(
                "ec_whatsapp_bot_analysis_phones"
            );

            if (!savedPhones) return;

            const parsed: unknown = JSON.parse(savedPhones);

            if (Array.isArray(parsed)) {
                setCampaignPhones(
                    [...new Set(
                        parsed
                            .filter((phone): phone is string => typeof phone === "string")
                            .map((phone) => normalizePhone(phone))
                            .filter(Boolean)
                    )]
                );
            }
        } catch (error) {
            console.error("Bot Analysis phones load failed:", error);
        } finally {
            sessionStorage.removeItem("ec_whatsapp_bot_analysis_phones");
        }
    }, [searchParams]);
    useEffect(() => {
        if (!requestedPhone || contacts.length === 0 && inbound.length === 0) {
            return;
        }

        const requestedNormalized = normalizePhone(requestedPhone);

        const matchingPhone =
            contacts.find(
                (contact) =>
                    normalizePhone(contact.phone_number) === requestedNormalized
            )?.phone_number ??
            inbound.find(
                (message) =>
                    normalizePhone(message.phone_number) === requestedNormalized
            )?.phone_number;

        if (matchingPhone) {
            openConversation(matchingPhone);
        }
    }, [requestedPhone, contacts, inbound]);
    const conversations = useMemo(() => {
        return conversationRows.map((conversation) => ({
            ...conversation,
            name:
                onlineEnquiries[
                    normalizeEnquiryPhone(conversation.phone)
                ]?.full_name?.trim() || conversation.name,
        }));
    }, [conversationRows, onlineEnquiries]);
    const selectedTemplate = approvedTemplates.find(
        (template) => template.id === selectedTemplateId
    );
    const groupedIncomingMessages = useMemo(() => {
        const groups = new Map<
            string,
            {
                phone: string;
                messages: InboundMessage[];
                latest: InboundMessage;
                count: number;
            }
        >();

        for (const message of incomingMessagePile) {
    const phone = normalizePhone(message.phone_number);

    if (!phone) continue;

            const existing = groups.get(phone);

            if (existing) {
                existing.messages.push(message);
                existing.count += 1;
            } else {
                groups.set(phone, {
                    phone,
                    messages: [message],
                    latest: message,
                    count: 1,
                });
            }
        }

        return [...groups.values()];
    }, [incomingMessagePile, selectedPhone]);

    const selectedTemplateBody =
        selectedTemplate?.components?.find(
            (component) => component.type?.toUpperCase() === "BODY"
        )?.text ?? "";

    const templateVariableCount = Math.max(
        0,
        ...Array.from(
            selectedTemplateBody.matchAll(/\{\{(\d+)\}\}/g),
            (match) => Number(match[1])
        )
    );
    const selectedLastInboundAt = useMemo(() => {
        const latest = selectedChatInbound.reduce<number | null>(
            (current, message) => {
                const timestamp = new Date(message.received_at).getTime();

                if (!Number.isFinite(timestamp)) return current;

                return current === null || timestamp > current
                    ? timestamp
                    : current;
            },
            null
        );

        return latest;
    }, [selectedChatInbound]);

    const isCustomerWindowOpen =
        selectedLastInboundAt !== null &&
        Date.now() >= selectedLastInboundAt &&
        Date.now() - selectedLastInboundAt < 24 * 60 * 60 * 1000;

    const selectedContact = contacts.find(
        (contact) =>
            normalizePhone(contact.phone_number) ===
            normalizePhone(selectedPhone)
    );
    useEffect(() => {
        selectedContactIdRef.current = selectedContact?.id ?? null;
    }, [selectedContact?.id]);
    const chatMessages = useMemo(() => {
        const inboundMessages: ChatMessage[] = selectedChatInbound.map(
            (message) => ({
                id: message.message_id || message.id,
                direction: "inbound",
                text: getMessageText(message.message_text, message.message_type),
                status: "received",
                at: message.received_at,
                isBot: false,
                botIsEnd: false,
            })
        );

        const outboundMessages: ChatMessage[] = selectedChatLogs.map(
            (message) => ({
                id: message.message_id ?? message.id,
                direction: "outbound",
                text: getMessageText(message.message_text, message.message_type),
                status: message.status ?? "sent",
                at: message.event_at,
                isBot: message.is_bot_message === true,
                botIsEnd: message.bot_is_end === true,
            })
        );

        const unique = new Map<string, ChatMessage>();

        for (const message of [...inboundMessages, ...outboundMessages]) {
            const key = `${message.direction}-${message.id}`;
            const existing = unique.get(key);

            if (
                !existing ||
                new Date(message.at).getTime() >=
                new Date(existing.at).getTime()
            ) {
                unique.set(key, message);
            }
        }

        return [...unique.values()].sort(
            (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()
        );
    }, [selectedChatInbound, selectedChatLogs]);


    // TEMPORARY DEBUG: WhatsApp Outbound Messages
    useEffect(() => {
        const phone = normalizePhone(selectedPhone);

        const matchingContacts = contacts.filter(
            (contact) =>
                normalizePhone(contact.phone_number) === phone
        );

        const outboundLogs = logs.filter(
            (message) => message.direction === "outbound"
        );

        console.group("WHATSAPP CONTACT MATCH DEBUG");

        console.log("selectedPhone:", selectedPhone);
        console.log("normalizedPhone:", phone);
        console.log("selectedContact:", selectedContact);
        console.log("selectedContactId:", selectedContact?.id);

        console.log("contactsCount:", contacts.length);
        console.log("matchingContacts:", matchingContacts);

        console.log("totalLogs:", logs.length);
        console.log("totalOutboundLogs:", outboundLogs.length);

        console.log(
            "outboundLogsContactIds:",
            [...new Set(outboundLogs.map((message) => message.contact_id))]
        );

        console.log(
            "outboundLogsForMatchingContacts:",
            outboundLogs.filter((message) =>
                matchingContacts.some(
                    (contact) => contact.id === message.contact_id
                )
            )
        );

        console.groupEnd();

    }, [selectedPhone, selectedContact?.id, contacts, logs]);


    const messagesContainerRef = useRef<HTMLDivElement>(null);
    const shouldAutoScrollRef = useRef(true);
    const previousSelectedPhoneRef = useRef("");



    useEffect(() => {
        const container = messagesContainerRef.current;
        if (!container) return;

        const conversationChanged =
            previousSelectedPhoneRef.current !== selectedPhone;

        previousSelectedPhoneRef.current = selectedPhone;

        if (conversationChanged) {
            shouldAutoScrollRef.current = true;
            container.scrollTop = container.scrollHeight;
            return;
        }

        if (shouldAutoScrollRef.current) {
            container.scrollTop = container.scrollHeight;
        }
    }, [chatMessages, selectedPhone]);
    async function sendBulkReply() {
        const phones = [
            ...new Set(bulkSelectedPhones.map(normalizePhone).filter(Boolean)),
        ];

        if (phones.length === 0 || sending) return;

        const message = draft.trim();

        if (messageMode === "template") {
            if (!selectedTemplate) {
                setError("Pehle ek approved WhatsApp template select karein.");
                return;
            }

            if (
                templateParameters.length !== templateVariableCount ||
                templateParameters.some((value) => !value.trim())
            ) {
                setError("Template ke sabhi required variables bharein.");
                return;
            }
        } else if (!message) {
            setError("Message likhein.");
            return;
        }

        if (messageMode === "text" && message.length > 4096) {
            setError("Message 4096 characters se chhota hona chahiye.");
            return;
        }

        if (messageMode !== "text" && messageMode !== "template" && message.length > 1024) {
            setError("Buttons/List message 1024 characters se chhota hona chahiye.");
            return;
        }

        const titles = [button1, button2, button3]
            .map((title) => title.trim())
            .filter(Boolean);

        if (messageMode === "buttons") {
            if (titles.length === 0) {
                setError("Kam se kam ek button title likhein.");
                return;
            }

            if (titles.some((title) => title.length > 60)) {
                setError("Button title maximum 20 characters ka hona chahiye.");
                return;
            }

            if (new Set(titles).size !== titles.length) {
                setError("Har button ka title alag rakhein.");
                return;
            }
        }

        const rows = listRows
            .map((row, index) => ({
                id: `option_${index + 1}`,
                title: row.title.trim(),
                description: row.description.trim(),
            }))
            .filter((row) => row.title);

        if (messageMode === "list") {
            if (!listButtonText.trim()) {
                setError("List button ka text likhein.");
                return;
            }

            if (rows.length === 0 || rows.length > 10) {
                setError("List mein 1 se 10 options hone chahiye.");
                return;
            }

            if (rows.some((row) => row.title.length > 24 || row.description.length > 72)) {
                setError("Option title maximum 24 aur description maximum 72 characters ka hona chahiye.");
                return;
            }

            if (new Set(rows.map((row) => row.title)).size !== rows.length) {
                setError("Har list option ka title alag rakhein.");
                return;
            }
        }

        let loggedMessage =
            messageMode === "template"
                ? `${selectedTemplate?.template_name ?? "WhatsApp Template"}\n${selectedTemplateBody.replace(
                    /\{\{(\d+)\}\}/g,
                    (_, number) => templateParameters[Number(number) - 1] ?? `{{${number}}}`
                )}`
                : messageMode === "buttons"
                    ? `${message}\n${titles.map((title) => `• ${title}`).join("\n")}`
                    : messageMode === "list"
                        ? `${message}\n${rows.map((row) => `• ${row.title}${row.description ? ` — ${row.description}` : ""}`).join("\n")}`
                        : message;

        setSending(true);
        setError("");
        setNotice("");

        let sent = 0;
        let skipped = 0;
        let failed = 0;
        let logFailures = 0;

        try {
            for (let index = 0; index < phones.length; index++) {
                const phone = phones[index];

                setNotice(`Sending ${index + 1} / ${phones.length} | Sent: ${sent} | Skipped: ${skipped} | Failed: ${failed}`);

                try {
                    const contact = contacts.find(
                        (item) => normalizePhone(item.phone_number) === phone
                    );

                    const consent = String(contact?.consent_status ?? "").toLowerCase();

                    if (
                        ["opted_out", "optout", "unsubscribed", "stopped", "blocked"].includes(consent)
                    ) {
                        skipped++;
                        continue;
                    }

                    const phoneVariants = [...new Set([phone, `+${phone}`])];

                    const { data: optedOutLeads, error: optOutError } = await supabase
                        .from("meta_leads")
                        .select("id")
                        .in("whatsapp_number", phoneVariants)
                        .eq("whatsapp_opted_out", true)
                        .limit(1);

                    if (optOutError || optedOutLeads?.length) {
                        skipped++;
                        continue;
                    }

                    if (messageMode !== "template") {
                        const latestInbound = latestInboundAtByPhone[phone] ?? null;
                        const now = Date.now();

                        if (
                            latestInbound === null ||
                            now < latestInbound ||
                            now - latestInbound >= 24 * 60 * 60 * 1000
                        ) {
                            skipped++;
                            continue;
                        }
                    }

                    let contactId = contact?.id ?? null;

                    if (!contactId) {
                        const { data: newContact, error: contactError } = await supabase
                            .from("whatsapp_contacts")
                            .upsert(
                                { phone_number: phone, name: phone },
                                { onConflict: "phone_number" }
                            )
                            .select("id")
                            .single();

                        if (contactError) throw contactError;

                        contactId = newContact?.id ?? null;
                    }

                    if (!contactId) {
                        throw new Error("Contact ID nahi mila.");
                    }

                    let requestBody: Record<string, unknown> = {
                        to: phone,
                        message,
                    };

                    if (messageMode === "template" && selectedTemplate) {
                        requestBody = {
                            to: phone,
                            type: "template",
                            template_name: selectedTemplate.template_name,
                            language_code: selectedTemplate.language_code,
                            template_parameters: templateParameters,
                        };
                    }

                    if (messageMode === "buttons") {
                        requestBody = {
                            ...requestBody,
                            type: "buttons",
                            buttons: titles.map((title, buttonIndex) => ({
                                id: `reply_${buttonIndex + 1}`,
                                title,
                            })),
                        };
                    }

                    if (messageMode === "list") {
                        requestBody = {
                            ...requestBody,
                            type: "list",
                            button_text: listButtonText.trim(),
                            sections: [{ title: "Options", rows }],
                        };
                    }

                    const { data, error: sendError } =
                        await supabase.functions.invoke("whatsapp-send", {
                            body: requestBody,
                        });

                    if (sendError) throw sendError;

                    if (!data?.success || !data?.message_id) {
                        throw new Error(data?.error || "Message send failed.");
                    }

                    const { error: logError } = await supabase
                        .from("whatsapp_message_logs")
                        .insert({
                            contact_id: contactId,
                            direction: "outbound",
                            message_id: data.message_id,
                            message_type:
                                messageMode === "template"
                                    ? "template"
                                    : messageMode === "text"
                                        ? "text"
                                        : "interactive",
                            message_text: loggedMessage,
                            status: data.initial_status ?? "accepted",
                            event_at: new Date().toISOString(),
                        });

                    if (logError) {
                        logFailures++;
                        console.error("Bulk message log save failed:", logError.message);
                    }

                    sent++;
                } catch (recipientError) {
                    failed++;
                    console.error(
                        `Bulk send failed for ${phone}:`,
                        recipientError
                    );
                }
            }

            setNotice(
                `Bulk sending completed. Sent: ${sent}, Skipped: ${skipped}, Failed: ${failed}` +
                (logFailures ? `, Log errors: ${logFailures}` : "")
            );

            if (sent > 0) {
                setDraft("");

                if (messageMode === "buttons") {
                    setButton1("");
                    setButton2("");
                    setButton3("");
                }

                if (messageMode === "list") {
                    setListButtonText("Choose an option");
                    setListRows([
                        { title: "", description: "" },
                        { title: "", description: "" },
                        { title: "", description: "" },
                    ]);
                }

                if (messageMode === "template") {
                    setSelectedTemplateId("");
                    setTemplateParameters([]);
                }

                setMessageMode("text");
            }

            await loadInbox(false);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Bulk sending failed."
            );
        } finally {
            setSending(false);
        }
    }
    async function sendReply() {
        if (bulkSelectedPhones.length > 0) {
            await sendBulkReply();
            return;
        }

        const message = draft.trim();
        const phone = normalizePhone(selectedPhone);

        if (!phone || sending) return;
        if (messageMode !== "template" && !isCustomerWindowOpen) {
            setError(
                "WhatsApp ki 24-hour customer service window band hai. Message bhejne ke liye approved WhatsApp Template select karein."
            );
            return;
        }
        if (messageMode === "template") {
            if (!selectedTemplate) {
                setError("Pehle ek approved WhatsApp template select karein.");
                return;
            }

            if (
                templateParameters.length !== templateVariableCount ||
                templateParameters.some((value) => !value.trim())
            ) {
                setError("Template ke sabhi required variables bharein.");
                return;
            }
        } else if (!message) {
            return;
        }

        if (messageMode === "text" && message.length > 4096) {
            setError("Message 4096 characters se chhota hona chahiye.");
            return;
        }

        if (messageMode !== "text" && message.length > 1024) {
            setError("Buttons/List message 1024 characters se chhota hona chahiye.");
            return;
        }

        let requestBody: Record<string, unknown> = {
            to: phone,
            message,
        };

        if (messageMode === "template" && selectedTemplate) {
            requestBody = {
                to: phone,
                type: "template",
                template_name: selectedTemplate.template_name,
                language_code: selectedTemplate.language_code,
                template_parameters: templateParameters,
            };
        }

        if (messageMode === "buttons") {
            const titles = [button1, button2, button3]
                .map((title) => title.trim())
                .filter(Boolean);


            if (titles.length === 0) {
                setError("Kam se kam ek button title likhein.");
                return;
            }

            if (titles.some((title) => title.length > 60)) {
                setError("Har button title maximum 20 characters ka hona chahiye.");
                return;
            }

            if (new Set(titles).size !== titles.length) {
                setError("Har button ka title alag rakhein.");
                return;
            }


            requestBody = {
                ...requestBody,
                type: "buttons",
                buttons: titles.map((title, index) => ({
                    id: `reply_${index + 1}`,
                    title,
                })),
            };
        }

        if (messageMode === "list") {
            const rows = listRows
                .map((row, index) => ({
                    id: `option_${index + 1}`,
                    title: row.title.trim(),
                    description: row.description.trim(),
                }))
                .filter((row) => row.title);

            if (!listButtonText.trim()) {
                setError("List button ka text likhein.");
                return;
            }

            if (rows.length === 0) {
                setError("Kam se kam ek list option likhein.");
                return;
            }

            if (rows.length > 10) {
                setError("List mein maximum 10 options ho sakte hain.");
                return;
            }

            if (rows.some((row) => row.title.length > 24 || row.description.length > 72)) {
                setError("Option title maximum 24 aur description maximum 72 characters ka hona chahiye.");
                return;
            }

            if (new Set(rows.map((row) => row.title)).size !== rows.length) {
                setError("Har list option ka title alag rakhein.");
                return;
            }

            requestBody = {
                ...requestBody,
                type: "list",
                button_text: listButtonText.trim(),
                sections: [
                    {
                        title: "Options",
                        rows,
                    },
                ],
            };
        }

        setSending(true);
        setError("");
        setNotice("");

        try {
            const { data, error: functionError } =
                await supabase.functions.invoke("whatsapp-send", {
                    body: requestBody,
                });

            if (functionError) throw functionError;

            if (!data?.success || !data?.message_id) {
                throw new Error(data?.error || "WhatsApp message send failed.");
            }

            let contact =
                selectedContact ??
                contacts.find(
                    (item) =>
                        normalizeEnquiryPhone(item.phone_number) === phone,
                );

            if (!contact) {
                const { data: newContact, error: contactError } = await supabase
                    .from("whatsapp_contacts")
                    .insert({
                        phone_number: phone,
                        name: phone,
                    })
                    .select("id,name,phone_number")
                    .single();

                if (!contactError && newContact) {
                    contact = newContact as Contact;
                }
            }

            const loggedMessage =
                messageMode === "template"
                    ? `${selectedTemplate?.template_name ?? "WhatsApp Template"}\n${selectedTemplateBody.replace(
                        /\{\{(\d+)\}\}/g,
                        (_, number) => templateParameters[Number(number) - 1] ?? `{{${number}}}`
                    )}`
                    : messageMode === "text"
                        ? message
                        : messageMode === "buttons"
                            ? `${message}\n${[button1, button2, button3]
                                .map((title) => title.trim())
                                .filter(Boolean)
                                .map((title) => `• ${title}`)
                                .join("\n")}`
                            : `${message}\n${listRows
                                .filter((row) => row.title.trim())
                                .map((row) => `• ${row.title.trim()}${row.description.trim() ? ` — ${row.description.trim()}` : ""}`)
                                .join("\n")}`;

            const { error: logError } = await supabase
                .from("whatsapp_message_logs")
                .insert({
                    contact_id: contact?.id ?? null,
                    direction: "outbound",
                    message_id: data.message_id,
                    message_type:
                        messageMode === "template"
                            ? "template"
                            : messageMode === "text"
                                ? "text"
                                : "interactive",
                    message_text: loggedMessage,
                    status: data.initial_status ?? "accepted",
                    event_at: new Date().toISOString(),
                });

            setDraft("");

            if (messageMode === "buttons") {
                setButton1("");
                setButton2("");
                setButton3("");
            }

            if (messageMode === "list") {
                setListButtonText("Choose an option");
                setListRows([
                    { title: "", description: "" },
                    { title: "", description: "" },
                    { title: "", description: "" },
                ]);
            }
            if (messageMode === "template") {
                setSelectedTemplateId("");
                setTemplateParameters([]);
            }
            setMessageMode("text");

            if (logError) {
                setNotice("Message send ho gaya, lekin chat history save nahi hui.");
            } else {
                setNotice("");
            }

            await loadInbox(false);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Message send failed.",
            );
        } finally {
            setSending(false);
        }
    }


    async function openConversation(phone: string) {
        const phoneKey = normalizePhone(phone);

        const { error: readError } = await supabase
            .from("whatsapp_inbox_message_status")
            .update({ is_read: true })
            .eq("phone_number", phone);

        if (readError) {
            setError("Read status update nahi hua: " + readError.message);
        } else {
            setUnreadCounts((current) => {
                const next = { ...current };
                delete next[phoneKey];
                return next;
            });
        }

        setSelectedPhone(phone);
        setMobileChatOpen(true);
        setNotice("");

        void loadSelectedChatHistory(phone);
    }
    async function clearIncomingNotifications() {
        const messageIds = incomingMessagePile.map((message) => message.id);

        if (messageIds.length === 0) {
            setIncomingMessagePile([]);
            return;
        }

        // Current session mein in notifications ko permanently hide rakhein.
        messageIds.forEach((id) => {
            dismissedNotificationIdsRef.current.add(id);
        });

        // Database response ka wait kiye bina window hide karein.
        setIncomingMessagePile([]);

        const { error: dismissError } = await supabase
            .from("whatsapp_inbox_message_status")
            .update({ notification_dismissed: true })
            .in("inbound_message_id", messageIds);

        if (dismissError) {
            setError(
                "Notifications clear nahi hui: " + dismissError.message
            );
        }
    }

    return (
        <main className="flex h-full min-h-[480px] flex-col overflow-hidden bg-white text-[#111b21]">
            {/* Compact page header */}


            {/* Inline alerts */}
            {error && (
                <div className="flex shrink-0 items-center gap-2 bg-red-50 px-4 py-2 text-sm text-red-700">
                    <AlertCircle size={16} className="shrink-0" />
                    <span className="min-w-0 flex-1 break-words">{error}</span>
                    <button
                        type="button"
                        onClick={() => setError("")}
                        className="shrink-0 px-2 font-bold"
                        aria-label="Dismiss error"
                    >
                        ×
                    </button>
                </div>
            )}

            {notice && (
                <div className="shrink-0 bg-green-50 px-4 py-2 text-xs text-green-800">
                    {notice}
                </div>
            )}


            {/* Animated Colorful WhatsApp Notification Board */}
            {groupedIncomingMessages.length > 0 && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-2 sm:p-5">

                    <div className="flex max-h-[96vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/40 bg-[#f8f5ed] shadow-2xl">

                        {/* Header */}
                        <div className="flex shrink-0 items-center justify-between bg-[#008069] px-4 py-3 text-white sm:px-5 sm:py-4">
                            <div className="flex items-center gap-3">
                                <div className="flex size-10 items-center justify-center rounded-xl bg-white/20">
                                    <Mail size={24} />
                                </div>
                                <div>
                                    <p className="text-base font-bold sm:text-lg">
                                        New WhatsApp Messages
                                    </p>
                                    <p className="text-xs text-green-100">
                                        आपके Inbox में नए Messages आए हैं
                                    </p>
                                </div>
                            </div>

                            <div className="flex size-10 items-center justify-center rounded-full bg-white text-lg font-bold text-[#008069]">
                                {groupedIncomingMessages.length}
                            </div>
                        </div>

                        {/* Animated Notice Board */}
                        <div className="relative h-[68vh] min-h-[300px] overflow-hidden bg-[#f3efe5]">

                            <style jsx>{`
                                .notification-card {
                                    animation-name: notification-float;
                                    animation-timing-function: ease-in-out;
                                    animation-iteration-count: infinite;
                                }

                               @keyframes notification-float {
    0%, 100% {
        transform: rotate(-5deg);
    }
    50% {
        transform: rotate(5deg);
    }
}
                            `}</style>

                            {groupedIncomingMessages.map((group, index) => {
                                const matchingContact = contacts.find(
                                    (contact) =>
                                        normalizePhone(contact.phone_number) === group.phone
                                );

                                const contactName =
                                    onlineEnquiries[
                                        normalizeEnquiryPhone(group.latest.phone_number)
                                    ]?.full_name?.trim() ||
                                    matchingContact?.name?.trim() ||
                                    group.latest.phone_number;

                                const colors = [
                                    "bg-yellow-200 border-yellow-300",
                                    "bg-pink-200 border-pink-300",
                                    "bg-sky-200 border-sky-300",
                                    "bg-green-200 border-green-300",
                                    "bg-purple-200 border-purple-300",
                                    "bg-orange-200 border-orange-300",
                                    "bg-rose-200 border-rose-300",
                                    "bg-cyan-200 border-cyan-300",
                                ];

                                const left = (index * 47 + 12) % 76 + 12;
                                const top = (index * 31 + 15) % 70 + 15;
                                const rotation = ((index * 17) % 15) - 7;

                                return (
                                    <div
                                        key={group.phone}
                                        className={`notification-card absolute z-10 flex h-32 w-40 flex-col items-center justify-center rounded-sm border p-3 pt-5 shadow-lg sm:h-36 sm:w-48 sm:p-4 ${colors[index % colors.length]}`}
                                        style={{
                                            left: `${left}%`,
                                            top: `${top}%`,
                                            transformOrigin: "50% -12px",
                                            animationDuration: `${2.2 + (index % 5) * 0.4}s`,
                                            animationDelay: `${(index % 7) * -0.4}s`,
                                        }}
                                    >
                                        {/* Thumbtack */}
                                        <div className="absolute -top-3 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border border-gray-400 bg-white shadow-md">
                                            <div className="size-2.5 rounded-full bg-red-500 shadow-inner" />
                                        </div>

                                        <p className="w-full truncate text-center text-sm font-extrabold text-gray-800 sm:text-base">
                                            {contactName}
                                        </p>

                                        <p className="mt-2 text-xs font-medium text-gray-600">
                                            {formatTime(group.latest.received_at)}
                                        </p>

                                        <div className="mt-3 rounded-full bg-white/75 px-3 py-1 text-xs font-bold text-gray-700">
                                            {group.count > 1
                                                ? `${group.count} Messages`
                                                : "New Message"}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Footer */}
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:px-5">
                            <p className="text-sm font-semibold text-gray-600">
                                {groupedIncomingMessages.length} Users Waiting · {incomingMessagePile.length} Messages
                            </p>

                            <button
                                type="button"
                                onClick={clearIncomingNotifications}
                                className="rounded-lg bg-[#008069] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#006e5b]"
                            >
                                OK – Clear All
                            </button>
                        </div>

                    </div>
                </div>
            )}


            {/* WhatsApp-style workspace */}
            <section className="flex min-h-0 flex-1 overflow-hidden bg-white border-t border-gray-200">
                {/* Conversation sidebar */}
                <aside
                    className={`${mobileChatOpen ? "hidden sm:flex" : "flex"
                        } w-full shrink-0 flex-col border-r border-gray-200 sm:w-[300px] md:w-[330px] lg:w-[360px] xl:w-[390px]`}
                >

                    {loading ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5">
                            <div className="relative flex size-16 items-center justify-center">
                                <div className="absolute inset-0 animate-ping rounded-full bg-green-100 opacity-60" />
                                <div className="relative flex size-14 items-center justify-center rounded-full bg-green-50">
                                    <LoaderCircle
                                        size={30}
                                        className="animate-spin text-[#008069]"
                                    />
                                </div>
                            </div>

                            <div className="text-center">
                                <p className="text-sm font-semibold text-gray-700">
                                    Chats load ho rahi hain...
                                </p>
                                <p className="mt-1 text-xs text-gray-500">
                                    Please wait, Inbox taiyar ho raha hai.
                                </p>
                            </div>

                            <div className="w-full max-w-[220px] space-y-3 pt-2">
                                {[1, 2, 3, 4].map((item) => (
                                    <div key={item} className="flex animate-pulse items-center gap-3">
                                        <div className="size-10 shrink-0 rounded-full bg-gray-200" />
                                        <div className="flex-1 space-y-2">
                                            <div className="h-3 w-2/3 rounded bg-gray-200" />
                                            <div className="h-2.5 w-full rounded bg-gray-100" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <InboxBulkActions
                            conversations={conversations}
                            selectedPhone={selectedPhone}
                            formSubmittedPhones={formSubmittedPhones}
                            contacts={contacts}
                            inbound={inbound}
                            latestInboundAtByPhone={latestInboundAtByPhone}
                            logs={logs}
                            botTemplates={botTemplates}
                            selectedBotId={selectedBotId}
                            onSelectedBotIdChange={setSelectedBotId}
                            activeBotPhones={activeBotPhones}
                            onOpenConversation={openConversation}
                            onRefreshInbox={loadInbox}
                            onSelectionChange={setBulkSelectedPhones}
                            campaignPhones={campaignPhones}
                            hasMoreConversations={hasMoreConversations}
                            loadingMoreConversations={loadingMoreConversations}
                            conversationFilter={conversationFilter}
                            totalConversationCount={totalConversationCount}
                            onConversationFilterChange={(nextFilter) => {
                                conversationFilterRef.current = nextFilter;
                                setConversationFilter(nextFilter);
                                setBulkSelectedPhones([]);
                                setTotalConversationCount(0);
                                void loadConversationPage(true, conversationPageSize, nextFilter);
                            }}
                            onLoadMoreConversations={() => {
                                void loadConversationPage(false);
                            }}
                            unreadCounts={unreadCounts}
                        />
                    )}
                </aside>

                {/* Chat panel */}
                <div
                    className={`${mobileChatOpen ? "flex" : "hidden"
                        } min-h-0 min-w-0 flex-1 flex-col sm:flex`}
                >

                    {bulkSelectedPhones.length > 0 ? (
                        <div className="flex min-h-0 flex-1 flex-col bg-[#f7f9fa]">
                            {/* Bulk Chat Header */}
                            <header className="relative z-10 flex shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-3 py-1.5 shadow-lg sm:px-4">

                                <button
                                    type="button"
                                    onClick={() => setMobileChatOpen(false)}
                                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-200 sm:hidden"
                                    aria-label="Back to chats"
                                >
                                    <ArrowLeft size={20} />
                                </button>

                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-sm font-semibold text-[#008069]">
                                        Bulk Chat
                                    </div>

                                    <div className="mt-0.5 text-sm text-gray-600">
                                        {bulkSelectedPhones.length} Contacts Selected
                                    </div>
                                </div>

                                {/* Bot Controls - Bulk Mode */}
                                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">

                                    <select
                                        value={selectedBotId}
                                        onChange={(event) => setSelectedBotId(event.target.value)}
                                        disabled={botLoading}
                                        title="Bot selection is available in Single Chat mode"
                                        className="w-40 max-w-[38vw] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 sm:w-48"
                                    >
                                        <option value="">Select an active bot...</option>
                                        {botTemplates.map((bot) => (
                                            <option key={bot.id} value={bot.id}>
                                                {bot.name}
                                            </option>
                                        ))}
                                    </select>

                                    <button
                                        type="button"
                                        onClick={openBotGrid}
                                        disabled={botLoading || botGridLoading}
                                        title="View bots with first questions"
                                        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-[#008069] hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <Grid2X2 size={19} />
                                    </button>

                                    <button
                                        type="button"
                                        disabled
                                        title="Start Bot is available in Single Chat mode"
                                        className="rounded-lg bg-[#008069] px-4 py-2 text-sm font-medium text-white opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Start Bot
                                    </button>

                                </div>
                            </header>
                            {/* Bulk Bot First Question Grid Popup */}
                            {botGridOpen && (
                                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 sm:p-6">
                                    <div className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">

                                        <div className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
                                            <div>
                                                <h2 className="text-base font-semibold text-gray-800">
                                                    Select Bot
                                                </h2>
                                                <p className="text-xs text-gray-500">
                                                    हर Bot का पहला Question देखकर चुनें।
                                                </p>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => setBotGridOpen(false)}
                                                className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100"
                                            >
                                                ✕
                                            </button>
                                        </div>

                                        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
                                            {botGridLoading ? (
                                                <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
                                                    <LoaderCircle size={20} className="animate-spin" />
                                                    Loading Bots...
                                                </div>
                                            ) : botFirstQuestions.length === 0 ? (
                                                <p className="py-10 text-center text-sm text-gray-500">
                                                    कोई Active Bot नहीं मिला।
                                                </p>
                                            ) : (
                                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                                                    {botFirstQuestions.map((bot) => {
                                                        const selected = selectedGridBotId === bot.id;

                                                        return (
                                                            <button
                                                                key={bot.id}
                                                                type="button"
                                                                onClick={() => setSelectedGridBotId(bot.id)}
                                                                disabled={!bot.question}
                                                                className={`flex min-h-32 flex-col rounded-xl border p-3 text-left transition ${selected
                                                                    ? "border-[#008069] bg-green-100 ring-2 ring-[#008069]"
                                                                    : bot.sourceTemplateId
                                                                        ? "border-green-400 bg-green-50 hover:border-green-600"
                                                                        : "border-gray-200 bg-white hover:border-[#008069] hover:bg-gray-50"
                                                                    } disabled:cursor-not-allowed disabled:opacity-50`}
                                                            >
                                                                <div className="flex w-full items-start justify-between gap-1">
                                                                    <span className="text-sm font-semibold text-gray-800">
                                                                        {bot.name}
                                                                    </span>

                                                                    {selected && (
                                                                        <Check
                                                                            size={17}
                                                                            className="shrink-0 text-[#008069]"
                                                                        />
                                                                    )}
                                                                </div>

                                                                <p className="mt-3 line-clamp-5 whitespace-pre-wrap break-words text-xs leading-5 text-gray-600">
                                                                    {bot.question || "First question available nahi hai."}
                                                                </p>

                                                                {bot.buttons.length > 0 && (
                                                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                                                        {bot.buttons.map((button, index) => (
                                                                            <span
                                                                                key={`${bot.id}-${index}`}
                                                                                className="rounded-full border border-[#008069]/30 bg-white px-2 py-1 text-[10px] font-medium text-[#008069]"
                                                                            >
                                                                                {button}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                )}

                                                                {bot.questionType === "text" && (
                                                                    <span className="mt-3 text-[10px] text-gray-400">
                                                                        Text Message
                                                                    </span>
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between gap-3 border-t bg-gray-50 px-4 py-3 sm:px-5">
                                            <span className="min-w-0 truncate text-xs text-gray-500">
                                                {botFirstQuestions.length} Bots available
                                            </span>

                                            <div className="flex shrink-0 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setBotGridOpen(false)}
                                                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                                                >
                                                    Cancel
                                                </button>

                                                <button
                                                    type="button"
                                                    disabled={
                                                        !selectedGridBotId ||
                                                        botLoading ||
                                                        !botFirstQuestions.find(
                                                            (bot) =>
                                                                bot.id === selectedGridBotId &&
                                                                bot.question
                                                        )
                                                    }
                                                    onClick={() => {
                                                        setSelectedBotId(selectedGridBotId);
                                                        setBotGridOpen(false);
                                                        setStartBotAfterGrid(false);
                                                    }}
                                                    className="rounded-lg bg-[#008069] px-5 py-2 text-sm font-semibold text-white hover:bg-[#006e5b] disabled:cursor-not-allowed disabled:bg-gray-300"
                                                >
                                                    OK – Select Bot
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                            {/* Blank Bulk Chat Area */}
                            <div className="flex flex-1 items-center justify-center px-6 text-center">
                                <div>
                                    <MessageCircle
                                        size={42}
                                        className="mx-auto mb-3 text-[#008069]"
                                    />
                                    <h3 className="text-lg font-medium text-gray-700">
                                        Ready to send bulk message
                                    </h3>
                                    <p className="mt-2 text-sm text-gray-500">
                                        Message will be sent to {bulkSelectedPhones.length} selected contacts.
                                    </p>
                                </div>
                            </div>

                            {/* Template Settings */}
                            {messageMode === "template" && (
                                <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-3 py-3 sm:px-4">
                                    <label className="block space-y-1">
                                        <span className="text-xs font-semibold text-gray-700">
                                            Approved WhatsApp Template
                                        </span>

                                        <select
                                            value={selectedTemplateId}
                                            onChange={(event) => {
                                                const template = approvedTemplates.find(
                                                    (item) => item.id === event.target.value
                                                );

                                                setSelectedTemplateId(event.target.value);

                                                const bodyText =
                                                    template?.components?.find(
                                                        (component) => component.type?.toUpperCase() === "BODY"
                                                    )?.text ?? "";

                                                const count = Math.max(
                                                    0,
                                                    ...Array.from(
                                                        bodyText.matchAll(/\{\{(\d+)\}\}/g),
                                                        (match) => Number(match[1])
                                                    )
                                                );

                                                setTemplateParameters(
                                                    Array.from({ length: count }, () => "")
                                                );
                                                setError("");
                                            }}
                                            disabled={sending}
                                            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                        >
                                            <option value="">Select an approved template...</option>
                                            {approvedTemplates.map((template) => (
                                                <option key={template.id} value={template.id}>
                                                    {template.template_name} ({template.language_code})
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    {approvedTemplates.length === 0 && (
                                        <p className="text-xs text-amber-700">
                                            Koi Active template nahi mila. Template Manager mein status sync karke check karein.
                                        </p>
                                    )}

                                    {selectedTemplate && (
                                        <div className="space-y-2">
                                            <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                                                {selectedTemplateBody || "Template body preview available nahi hai."}
                                            </p>

                                            {Array.from(
                                                { length: templateVariableCount },
                                                (_, index) => (
                                                    <input
                                                        key={`${selectedTemplate.id}-${index}`}
                                                        value={templateParameters[index] ?? ""}
                                                        onChange={(event) =>
                                                            setTemplateParameters((current) =>
                                                                current.map((value, i) =>
                                                                    i === index ? event.target.value : value
                                                                )
                                                            )
                                                        }
                                                        maxLength={1024}
                                                        placeholder={`Variable {{${index + 1}}} (required)`}
                                                        disabled={sending}
                                                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                    />
                                                )
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Reply Buttons / List Settings */}
                            {messageMode !== "text" && messageMode !== "template" && (
                                <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-3 py-3 sm:px-4">
                                    {messageMode === "buttons" ? (
                                        <div className="space-y-2">
                                            <p className="text-xs font-semibold text-gray-700">
                                                Reply Buttons (maximum 3)
                                            </p>

                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                <input
                                                    value={button1}
                                                    onChange={(event) => setButton1(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 1 (required)"
                                                    disabled={sending}
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />

                                                <input
                                                    value={button2}
                                                    onChange={(event) => setButton2(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 2 (optional)"
                                                    disabled={sending}
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />

                                                <input
                                                    value={button3}
                                                    onChange={(event) => setButton3(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 3 (optional)"
                                                    disabled={sending}
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            <p className="text-xs font-semibold text-gray-700">
                                                List Message (maximum 10 options)
                                            </p>

                                            <input
                                                value={listButtonText}
                                                onChange={(event) => setListButtonText(event.target.value)}
                                                maxLength={60}
                                                placeholder="List button text"
                                                disabled={sending}
                                                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                            />

                                            {listRows.map((row, index) => (
                                                <div
                                                    key={index}
                                                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                                                >
                                                    <input
                                                        value={row.title}
                                                        onChange={(event) =>
                                                            setListRows((current) =>
                                                                current.map((item, i) =>
                                                                    i === index
                                                                        ? { ...item, title: event.target.value }
                                                                        : item
                                                                )
                                                            )
                                                        }
                                                        maxLength={24}
                                                        placeholder={`Option ${index + 1} (required)`}
                                                        disabled={sending}
                                                        className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                    />

                                                    <input
                                                        value={row.description}
                                                        onChange={(event) =>
                                                            setListRows((current) =>
                                                                current.map((item, i) =>
                                                                    i === index
                                                                        ? { ...item, description: event.target.value }
                                                                        : item
                                                                )
                                                            )
                                                        }
                                                        maxLength={72}
                                                        placeholder="Description (optional)"
                                                        disabled={sending}
                                                        className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                    />
                                                </div>
                                            ))}

                                            <button
                                                type="button"
                                                disabled={listRows.length >= 10 || sending}
                                                onClick={() =>
                                                    setListRows((current) => [
                                                        ...current,
                                                        { title: "", description: "" },
                                                    ])
                                                }
                                                className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                + Add option
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Bulk Message Composer */}
                            <form
                                onSubmit={(event) => event.preventDefault()}
                                className="shrink-0 border-t border-gray-200 bg-transparent px-2 py-2 sm:px-4 sm:py-3"
                            >
                                <div className="flex items-end gap-2 sm:gap-3">
                                    <select
                                        value={messageMode}
                                        onChange={(event) => {
                                            const mode = event.target.value as
                                                "text" | "buttons" | "list" | "template";

                                            setMessageMode(mode);
                                            setError("");
                                            setNotice("");

                                            if (mode !== "template") {
                                                setSelectedTemplateId("");
                                                setTemplateParameters([]);
                                            }
                                        }}
                                        disabled={sending}
                                        aria-label="Message type"
                                        className="h-11 w-28 shrink-0 rounded-xl border border-gray-200 bg-white px-2 text-sm outline-none focus:border-[#008069] sm:w-36"
                                    >
                                        <option value="text">Normal Text</option>
                                        <option value="buttons">Reply Buttons</option>
                                        <option value="list">List Message</option>
                                        <option value="template">WhatsApp Template</option>
                                    </select>

                                    {messageMode !== "template" ? (
                                        <div className="flex min-h-11 min-w-0 flex-1 items-end rounded-xl bg-white px-3 py-1.5 shadow-sm">
                                            <textarea
                                                value={draft}
                                                onChange={(event) => setDraft(event.target.value)}
                                                maxLength={4096}
                                                rows={1}
                                                placeholder="Type a message"
                                                disabled={sending}
                                                className="min-h-8 max-h-32 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-1.5 text-sm leading-5 outline-none placeholder:text-gray-500 [field-sizing:content]"
                                            />
                                        </div>
                                    ) : (
                                        <div className="min-w-0 flex-1" />
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => void sendReply()}
                                        disabled={
                                            sending ||
                                            (messageMode === "template"
                                                ? !selectedTemplateId ||
                                                templateParameters.length !== templateVariableCount ||
                                                templateParameters.some((value) => !value.trim())
                                                : !draft.trim())
                                        }
                                        title={sending ? "Sending..." : "Send bulk message"}
                                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white hover:bg-[#006b58] disabled:cursor-not-allowed disabled:bg-gray-300"
                                    >
                                        {sending ? (
                                            <LoaderCircle size={19} className="animate-spin" />
                                        ) : (
                                            <Send size={19} />
                                        )}
                                    </button>
                                </div>
                            </form>
                        </div>
                    ) : selectedPhone ? (


                        <>
                            {/* Chat contact header */}

                            <header className="relative z-10 flex shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-3 py-1.5 shadow-lg sm:px-4">

                                <button
                                    type="button"
                                    onClick={() => setMobileChatOpen(false)}
                                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-200 sm:hidden"
                                    aria-label="Back to chats"
                                >
                                    <ArrowLeft size={20} />
                                </button>

                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <div className="truncate text-sm font-semibold">
                                            {selectedContact?.name || selectedPhone}
                                        </div>

                                        {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)] && (
                                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                                {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].demo_class_time && (
                                                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">
                                                        Demo: {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].demo_class_time}
                                                    </span>
                                                )}

                                                {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].education && (
                                                    <span className="rounded bg-purple-50 px-1.5 py-0.5 text-purple-700">
                                                        Education: {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].education}
                                                    </span>
                                                )}

                                                {onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].english_level && (
                                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                                                        English: {
                                                            onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].english_level === "need_advanced_batch"
                                                                ? "Advanced Batch की जरूरत है"
                                                                : onlineEnquiries[normalizeEnquiryPhone(selectedPhone)].english_level
                                                        }
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="mt-0.5 flex items-center gap-1 text-sm text-gray-600">
                                        <Phone size={13} />
                                        <span>{selectedPhone}</span>
                                    </div>
                                </div>
                                {/* Bot Starter */}

                                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                                    <select
                                        value={selectedBotId}
                                        onChange={(event) => setSelectedBotId(event.target.value)}
                                        disabled={botLoading}
                                        className="w-40 max-w-[38vw] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#008069] sm:w-48"
                                    >
                                        <option value="">Select an active bot...</option>
                                        {botTemplates.map((bot) => (
                                            <option key={bot.id} value={bot.id}>
                                                {bot.name}
                                            </option>
                                        ))}
                                    </select>

                                    <button
                                        type="button"
                                        onClick={openBotGrid}
                                        disabled={botLoading || botGridLoading}
                                        title="View bots with first questions"
                                        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-[#008069] hover:bg-green-50 disabled:opacity-50"
                                    >
                                        {botGridLoading ? (
                                            <LoaderCircle size={19} className="animate-spin" />
                                        ) : (
                                            <Grid2X2 size={19} />
                                        )}
                                    </button>

                                    <button
                                        ref={startBotButtonRef}
                                        type="button"
                                        disabled={
                                            !selectedBotId ||
                                            !selectedPhone ||
                                            botLoading ||
                                            selectedBotActive
                                        }
                                        onClick={async () => {
                                            const phone = normalizePhone(selectedPhone);

                                            if (!selectedBotId || !phone || botLoading) return;

                                            setBotLoading(true);
                                            setError("");
                                            setNotice("");

                                            try {
                                                const bot = botTemplates.find(
                                                    (item) => item.id === selectedBotId
                                                );

                                                if (!bot) {
                                                    throw new Error("Selected Bot nahi mila.");
                                                }

                                                const { data: existingSession, error: sessionError } =
                                                    await supabase
                                                        .from("whatsapp_bot_sessions")
                                                        .select("id")
                                                        .eq("phone_number", phone)
                                                        .eq("status", "active")
                                                        .maybeSingle();

                                                if (sessionError) throw sessionError;

                                                if (existingSession) {
                                                    throw new Error(
                                                        "Is customer ke liye ek active Bot Session pehle se chal raha hai."
                                                    );
                                                }

                                                const { data: botData, error: botError } = await supabase
                                                    .from("whatsapp_bot_templates")
                                                    .select("flow")
                                                    .eq("id", selectedBotId)
                                                    .eq("status", "active")
                                                    .single();

                                                if (botError) throw botError;

                                                const nodes = Array.isArray(botData.flow?.nodes)
                                                    ? botData.flow.nodes
                                                    : [];

                                                if (nodes.length === 0) {
                                                    throw new Error("Is Bot mein koi Question nahi hai.");
                                                }

                                                // Step 1: Pehla Question prepare karein
                                                const firstNode = nodes[0];

                                                if (!firstNode.id || !firstNode.question?.trim()) {
                                                    throw new Error("First question ka message khaali hai.");
                                                }

                                                const options = Array.isArray(firstNode.options)
                                                    ? firstNode.options
                                                    : [];

                                                let requestBody: Record<string, unknown>;
                                                let loggedMessage = firstNode.question;
                                                let loggedMessageType = "text";

                                                if (firstNode.type === "text") {
                                                    requestBody = {
                                                        to: phone,
                                                        type: "text",
                                                        message: firstNode.question,
                                                    };
                                                } else if (firstNode.type === "buttons") {
                                                    if (options.length < 1 || options.length > 3) {
                                                        throw new Error("Reply Buttons ke liye 1 se 3 options zaroori hain.");
                                                    }

                                                    requestBody = {
                                                        to: phone,
                                                        type: "buttons",
                                                        message: firstNode.question,
                                                        buttons: options.map((option: { id: string; title: string }) => ({
                                                            id: option.id,
                                                            title: option.title,
                                                        })),
                                                    };

                                                    loggedMessageType = "interactive";
                                                    loggedMessage += "\n" + options
                                                        .map((option: { title: string }) => `• ${option.title}`)
                                                        .join("\n");
                                                } else if (firstNode.type === "list") {
                                                    if (options.length < 1 || options.length > 10) {
                                                        throw new Error("List ke liye 1 se 10 options zaroori hain.");
                                                    }

                                                    requestBody = {
                                                        to: phone,
                                                        type: "list",
                                                        message: firstNode.question,
                                                        button_text: "Options",
                                                        sections: [
                                                            {
                                                                title: "Options",
                                                                rows: options.map(
                                                                    (option: { id: string; title: string }) => ({
                                                                        id: option.id,
                                                                        title: option.title,
                                                                    })
                                                                ),
                                                            },
                                                        ],
                                                    };

                                                    loggedMessageType = "interactive";
                                                    loggedMessage += "\n" + options
                                                        .map((option: { title: string }) => `• ${option.title}`)
                                                        .join("\n");
                                                } else if (firstNode.type === "url_button") {
                                                    const buttonText = String(
                                                        firstNode.urlButtonText ?? ""
                                                    ).trim();

                                                    const buttonUrl = String(
                                                        firstNode.urlButtonUrl ?? ""
                                                    ).trim();

                                                    if (!buttonText) {
                                                        throw new Error(
                                                            "URL Button ka naam khaali hai."
                                                        );
                                                    }

                                                    if (buttonText.length > 20) {
                                                        throw new Error(
                                                            "URL Button ka naam maximum 20 characters ka hona chahiye."
                                                        );
                                                    }

                                                    let parsedUrl: URL;

                                                    try {
                                                        parsedUrl = new URL(buttonUrl);
                                                    } catch {
                                                        throw new Error(
                                                            "URL Button ka URL sahi nahi hai."
                                                        );
                                                    }

                                                    if (
                                                        parsedUrl.protocol !== "https:" ||
                                                        !parsedUrl.hostname.includes(".")
                                                    ) {
                                                        throw new Error(
                                                            "URL Button ke liye valid HTTPS URL chahiye."
                                                        );
                                                    }

                                                    loggedMessage =
                                                        `${firstNode.question}\n\n${buttonText}: ${parsedUrl.href}`;

                                                    requestBody = {
                                                        to: phone,
                                                        type: "text",
                                                        message: loggedMessage,
                                                    };

                                                    loggedMessageType = "text";
                                                } else {
                                                    throw new Error(
                                                        "Question type Text, Buttons, List ya URL Button hona chahiye."
                                                    );
                                                }

                                                // Step 2: WhatsApp par pehla question bhejein
                                                const { data: sendData, error: sendError } =
                                                    await supabase.functions.invoke("whatsapp-send", {
                                                        body: requestBody,
                                                    });

                                                if (sendError) throw sendError;

                                                if (!sendData?.success || !sendData?.message_id) {
                                                    throw new Error(sendData?.error || "Pehla WhatsApp question send nahi hua.");
                                                }

                                                // Step 3: Message log save karein
                                                const { data: contact } = await supabase
                                                    .from("whatsapp_contacts")
                                                    .select("id")
                                                    .eq("phone_number", phone)
                                                    .maybeSingle();

                                                const { error: logError } = await supabase
                                                    .from("whatsapp_message_logs")
                                                    .insert({
                                                        contact_id: contact?.id ?? null,
                                                        direction: "outbound",
                                                        message_id: sendData.message_id,
                                                        message_type: loggedMessageType,
                                                        message_text: loggedMessage,
                                                        status: sendData.initial_status ?? "accepted",
                                                        event_at: new Date().toISOString(),
                                                    });

                                                if (logError) {
                                                    console.error("Bot message log save failed:", logError.message);
                                                }

                                                // Step 4: Session create karein
                                                const { error: insertError } = await supabase
                                                    .from("whatsapp_bot_sessions")
                                                    .insert({
                                                        bot_id: selectedBotId,
                                                        phone_number: phone,
                                                        current_node_id: firstNode.id,
                                                        status: "active",
                                                    });

                                                if (insertError) throw insertError;

                                                window.alert(
                                                    `Bot "${bot.name}" ka pehla question ${phone} ko bhej diya gaya.`
                                                );

                                                await loadInbox(false);
                                            } catch (err) {
                                                setError(
                                                    err instanceof Error
                                                        ? err.message
                                                        : "Bot start nahi ho saka."
                                                );
                                            } finally {
                                                setBotLoading(false);
                                            }
                                        }}
                                        className="rounded-lg bg-[#008069] px-4 py-2 text-sm font-medium text-white hover:bg-[#006e5b] disabled:cursor-not-allowed disabled:bg-gray-300"
                                    >
                                        {botLoading ? "Starting..." : "Start Bot"}
                                    </button>
                                    {selectedBotActive && (
                                        <button
                                            type="button"
                                            disabled={endingBot}
                                            onClick={async () => {
                                                if (!selectedPhone || endingBot) return;

                                                setEndingBot(true);
                                                setError("");
                                                setNotice("");

                                                try {
                                                    const phone = normalizePhone(selectedPhone);

                                                    const { error: endError } = await supabase
                                                        .from("whatsapp_bot_sessions")
                                                        .update({ status: "paused" })
                                                        .eq("phone_number", phone)
                                                        .eq("status", "active");

                                                    if (endError) throw endError;

                                                    await loadInbox(false);
                                                    setNotice("Bot Session successfully ended.");
                                                } catch (err) {
                                                    setError(
                                                        err instanceof Error
                                                            ? err.message
                                                            : "Bot Session end nahi hua."
                                                    );
                                                } finally {
                                                    setEndingBot(false);
                                                }
                                            }}
                                            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                                        >
                                            {endingBot ? "Ending..." : "End Bot"}
                                        </button>
                                    )}
                                </div>
                            </header>
                            {/* Bot First Question Grid Popup */}
                            {botGridOpen && (
                                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 sm:p-6">
                                    <div className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">

                                        <div className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
                                            <div>
                                                <h2 className="text-base font-semibold text-gray-800">
                                                    Select Bot
                                                </h2>
                                                <p className="text-xs text-gray-500">
                                                    हर Bot का पहला Question देखकर चुनें।
                                                </p>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => setBotGridOpen(false)}
                                                className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100"
                                            >
                                                ✕
                                            </button>
                                        </div>

                                        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">

                                            {botGridLoading ? (
                                                <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
                                                    <LoaderCircle size={20} className="animate-spin" />
                                                    Loading Bots...
                                                </div>
                                            ) : botFirstQuestions.length === 0 ? (
                                                <p className="py-10 text-center text-sm text-gray-500">
                                                    कोई Active Bot नहीं मिला।
                                                </p>
                                            ) : (
                                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">

                                                    {botFirstQuestions.map((bot) => {
                                                        const selected =
                                                            selectedGridBotId === bot.id;

                                                        return (
                                                            <button
                                                                key={bot.id}
                                                                type="button"
                                                                onClick={() =>
                                                                    setSelectedGridBotId(bot.id)
                                                                }
                                                                disabled={!bot.question}
                                                                className={`flex min-h-32 flex-col rounded-xl border p-3 text-left transition ${selected
                                                                    ? "border-[#008069] bg-green-100 ring-2 ring-[#008069]"
                                                                    : bot.sourceTemplateId
                                                                        ? "border-green-400 bg-green-50 hover:border-green-600"
                                                                        : "border-gray-200 bg-white hover:border-[#008069] hover:bg-gray-50"
                                                                    } disabled:cursor-not-allowed disabled:opacity-50`}
                                                            >
                                                                <div className="flex w-full items-start justify-between gap-1">
                                                                    <span className="text-sm font-semibold text-gray-800">
                                                                        {bot.name}
                                                                    </span>

                                                                    {selected && (
                                                                        <Check
                                                                            size={17}
                                                                            className="shrink-0 text-[#008069]"
                                                                        />
                                                                    )}
                                                                </div>

                                                                <p className="mt-3 line-clamp-5 whitespace-pre-wrap break-words text-xs leading-5 text-gray-600">
                                                                    {bot.question || "First question available nahi hai."}
                                                                </p>

                                                                {bot.buttons.length > 0 && (
                                                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                                                        {bot.buttons.map((button, index) => (
                                                                            <span
                                                                                key={`${bot.id}-${index}`}
                                                                                className="rounded-full border border-[#008069]/30 bg-white px-2 py-1 text-[10px] font-medium text-[#008069]"
                                                                            >
                                                                                {button}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                )}

                                                                {bot.questionType === "text" && (
                                                                    <span className="mt-3 text-[10px] text-gray-400">
                                                                        Text Message
                                                                    </span>
                                                                )}
                                                            </button>
                                                        );
                                                    })}

                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between gap-3 border-t bg-gray-50 px-4 py-3 sm:px-5">
                                            <span className="min-w-0 truncate text-xs text-gray-500">
                                                {botFirstQuestions.length} Bots available
                                            </span>

                                            <div className="flex shrink-0 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setBotGridOpen(false)}
                                                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                                                >
                                                    Cancel
                                                </button>

                                                <button
                                                    type="button"
                                                    disabled={
                                                        !selectedGridBotId ||
                                                        botLoading ||
                                                        selectedBotActive ||
                                                        !botFirstQuestions.find(
                                                            (bot) =>
                                                                bot.id === selectedGridBotId &&
                                                                bot.question
                                                        )
                                                    }
                                                    onClick={() => {
                                                        setSelectedBotId(selectedGridBotId);
                                                        setBotGridOpen(false);

                                                        if (bulkSelectedPhones.length === 0) {
                                                            setStartBotAfterGrid(true);
                                                        }
                                                    }}
                                                    className="rounded-lg bg-[#008069] px-5 py-2 text-sm font-semibold text-white hover:bg-[#006e5b] disabled:cursor-not-allowed disabled:bg-gray-300"
                                                >
                                                    OK – Send
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Messages */}

                            <div
                                ref={messagesContainerRef}
                                onScroll={(event) => {
                                    const container = event.currentTarget;

                                    const distanceFromBottom =
                                        container.scrollHeight -
                                        container.scrollTop -
                                        container.clientHeight;

                                    shouldAutoScrollRef.current = distanceFromBottom < 100;
                                }}
                                className="relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#efeae2] px-3 py-4 sm:px-5 md:px-8"
                            >

                                <div
                                    className="pointer-events-none absolute inset-0 opacity-[0.12]"
                                    style={{
                                        backgroundImage:
                                            "radial-gradient(#9a8f80 0.7px, transparent 0.7px)",
                                        backgroundSize: "18px 18px",
                                    }}
                                />
                                {(hasMoreInboundMessages || hasMoreOutboundMessages) && (
                                    <div className="relative z-10 mb-3 flex justify-center">
                                        <button
                                            type="button"
                                            onClick={() => void loadOlderSelectedChatMessages()}
                                            disabled={loadingOlderMessages || chatHistoryLoading}
                                            className="rounded-full border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {loadingOlderMessages
                                                ? "Loading older messages..."
                                                : "Load Older Messages"}
                                        </button>
                                    </div>
                                )}

                                <div className="relative z-10 my-0 flex flex-col gap-2">

                                    {chatMessages.length === 0 ? (
                                        <div className="m-auto mt-8 max-w-xs rounded-lg bg-[#fff7df] px-4 py-3 text-center text-xs leading-5 text-gray-600 shadow-sm">
                                            Messages sent or received with this contact will appear
                                            here.
                                        </div>
                                    ) : (
                                        chatMessages.map((message, index) => {
                                            const outgoing = message.direction === "outbound";
                                            const botLines = message.isBot ? message.text.split("\n") : [];

                                            const botOptions = botLines
                                                .filter((line) => /^\s*•\s*/.test(line))
                                                .map((line) => line.replace(/^\s*•\s*/, "").trim());

                                            const botQuestion = message.isBot
                                                ? botLines
                                                    .filter((line) => !/^\s*•\s*/.test(line))
                                                    .join("\n")
                                                    .trim()
                                                : message.text;
                                            const previous = chatMessages[index - 1];

                                            const showDate =
                                                !previous ||
                                                new Date(previous.at).toDateString() !==
                                                new Date(message.at).toDateString();

                                            return (
                                                <div
                                                    key={`${message.direction}-${message.id}-${index}`}
                                                    className="flex w-full flex-col"
                                                >
                                                    {showDate && (
                                                        <div className="my-2 flex justify-center">
                                                            <span className="rounded-md bg-white/90 px-3 py-1 text-[10px] text-gray-600 shadow-sm">
                                                                {new Date(message.at).toLocaleDateString(
                                                                    "en-IN",
                                                                    {
                                                                        day: "numeric",
                                                                        month: "short",
                                                                        year: "numeric",
                                                                    },
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}

                                                    <div
                                                        className={`flex ${outgoing ? "justify-end" : "justify-start"
                                                            }`}
                                                    >
                                                        <div
                                                            className={`max-w-[92%] rounded-lg px-3 py-2 shadow-sm sm:max-w-[82%] md:max-w-[75%] lg:max-w-[68%] ${message.isBot
                                                                ? message.botIsEnd
                                                                    ? "rounded-tr-none bg-[#fff4d6]"
                                                                    : "rounded-tr-none bg-[#d9fdd3]"
                                                                : outgoing
                                                                    ? "rounded-tr-none bg-[#d9fdd3]"
                                                                    : "rounded-tl-none bg-white"
                                                                }`}
                                                        >
                                                            {message.isBot && (
                                                                <div className="mb-2 flex items-center gap-1.5">
                                                                    <span className="rounded bg-[#128c7e] px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white">
                                                                        BOT
                                                                    </span>

                                                                    {message.botIsEnd && (
                                                                        <span className="text-[10px] font-semibold text-amber-800">
                                                                            BOT ENDED · TEAM TO TAKE OVER
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}

                                                            <p className="whitespace-pre-wrap break-words text-[13px] leading-[1.5] text-[#111b21] sm:text-sm">
                                                                {message.isBot ? botQuestion || "(Empty message)" : message.text || "(Empty message)"}
                                                            </p>

                                                            {message.isBot && botOptions.length > 0 && (
                                                                <div className="mt-2 space-y-1.5">
                                                                    {botOptions.map((option, optionIndex) => (
                                                                        <div
                                                                            key={`${message.id}-option-${optionIndex}`}
                                                                            className="rounded-md border border-[#b7d9cd] bg-white px-3 py-2 text-[12px] font-medium text-[#128c7e] shadow-sm"
                                                                        >
                                                                            {option}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            <div className="mt-2 flex items-center justify-end gap-1.5">
                                                                <span className="text-[10px] text-gray-500">
                                                                    {formatChatDate(message.at)}
                                                                </span>

                                                                {outgoing && (
                                                                    <span
                                                                        className="flex items-center gap-0.5"
                                                                        title={message.status}
                                                                    >
                                                                        <StatusIcon status={message.status} />
                                                                        <span className="max-w-20 truncate text-[9px] text-gray-500">
                                                                            {message.status}
                                                                        </span>
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            {/* Message composer */}


                            {messageMode === "template" && (
                                <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-3 py-3 sm:px-4">
                                    <label className="block space-y-1">
                                        <span className="text-xs font-semibold text-gray-700">
                                            Approved WhatsApp Template
                                        </span>
                                        <select
                                            value={selectedTemplateId}
                                            onChange={(event) => {
                                                const template = approvedTemplates.find(
                                                    (item) => item.id === event.target.value
                                                );

                                                setSelectedTemplateId(event.target.value);

                                                const bodyText =
                                                    template?.components?.find(
                                                        (component) => component.type?.toUpperCase() === "BODY"
                                                    )?.text ?? "";

                                                const count = Math.max(
                                                    0,
                                                    ...Array.from(
                                                        bodyText.matchAll(/\{\{(\d+)\}\}/g),
                                                        (match) => Number(match[1])
                                                    )
                                                );

                                                setTemplateParameters(Array.from({ length: count }, () => ""));
                                                setError("");
                                            }}
                                            disabled={sending}
                                            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                        >
                                            <option value="">Select an approved template...</option>
                                            {approvedTemplates.map((template) => (
                                                <option key={template.id} value={template.id}>
                                                    {template.template_name} ({template.language_code})
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    {approvedTemplates.length === 0 && (
                                        <p className="text-xs text-amber-700">
                                            Koi Active template nahi mila. Template Manager mein status sync karke check karein.
                                        </p>
                                    )}

                                    {selectedTemplate && (
                                        <div className="space-y-2">
                                            <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                                                {selectedTemplateBody || "Template body preview available nahi hai."}
                                            </p>

                                            {Array.from({ length: templateVariableCount }, (_, index) => (
                                                <input
                                                    key={`${selectedTemplate.id}-${index}`}
                                                    value={templateParameters[index] ?? ""}
                                                    onChange={(event) =>
                                                        setTemplateParameters((current) =>
                                                            current.map((value, i) =>
                                                                i === index ? event.target.value : value
                                                            )
                                                        )
                                                    }
                                                    maxLength={1024}
                                                    placeholder={`Variable {{${index + 1}}} (required)`}
                                                    disabled={sending}
                                                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            {messageMode !== "text" && messageMode !== "template" && (
                                <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-3 py-3 sm:px-4">
                                    {messageMode === "buttons" ? (
                                        <div className="space-y-2">
                                            <p className="text-xs font-semibold text-gray-700">
                                                Reply Buttons (maximum 3)
                                            </p>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                <input
                                                    value={button1}
                                                    onChange={(event) => setButton1(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 1 (required)"
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />
                                                <input
                                                    value={button2}
                                                    onChange={(event) => setButton2(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 2 (optional)"
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />
                                                <input
                                                    value={button3}
                                                    onChange={(event) => setButton3(event.target.value)}
                                                    maxLength={60}
                                                    placeholder="Button 3 (optional)"
                                                    className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            <p className="text-xs font-semibold text-gray-700">
                                                List Message (maximum 10 options)
                                            </p>
                                            <input
                                                value={listButtonText}
                                                onChange={(event) => setListButtonText(event.target.value)}
                                                maxLength={60}
                                                placeholder="List button text"
                                                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                            />
                                            {listRows.map((row, index) => (
                                                <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                    <input
                                                        value={row.title}
                                                        onChange={(event) =>
                                                            setListRows((current) =>
                                                                current.map((item, i) =>
                                                                    i === index ? { ...item, title: event.target.value } : item
                                                                )
                                                            )
                                                        }
                                                        maxLength={24}
                                                        placeholder={`Option ${index + 1} (required)`}
                                                        className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                    />
                                                    <input
                                                        value={row.description}
                                                        onChange={(event) =>
                                                            setListRows((current) =>
                                                                current.map((item, i) =>
                                                                    i === index ? { ...item, description: event.target.value } : item
                                                                )
                                                            )
                                                        }
                                                        maxLength={72}
                                                        placeholder="Description (optional)"
                                                        className="min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#008069]"
                                                    />
                                                </div>
                                            ))}
                                            <button
                                                type="button"
                                                disabled={listRows.length >= 10}
                                                onClick={() =>
                                                    setListRows((current) => [
                                                        ...current,
                                                        { title: "", description: "" },
                                                    ])
                                                }
                                                className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                + Add option
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            <form
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    void sendReply();
                                }}
                                className="shrink-0 border-t border-gray-200 bg-transparent px-2 py-2 sm:px-4 sm:py-3"
                            >
                                <div className="bg-white"></div>

                                <div className="flex items-end gap-2 sm:gap-3">
                                    <select
                                        value={messageMode}
                                        onChange={(event) => {
                                            const mode = event.target.value as "text" | "buttons" | "list" | "template";
                                            setMessageMode(mode);
                                            setError("");
                                            setNotice("");
                                            if (mode !== "template") {
                                                setSelectedTemplateId("");
                                                setTemplateParameters([]);
                                            }
                                        }}
                                        disabled={sending}
                                        aria-label="Message type"
                                        className="h-11 w-28 shrink-0 rounded-xl border border-gray-200 bg-white px-2 text-sm outline-none focus:border-[#008069] sm:w-36"
                                    >
                                        <option value="text">
                                            {isCustomerWindowOpen ? "Normal Text" : "Normal Text (Window Closed)"}
                                        </option>
                                        <option value="buttons">Reply Buttons</option>
                                        <option value="list">List Message</option>
                                        <option value="template">WhatsApp Template</option>
                                    </select>
                                    {messageMode !== "template" ? (
                                        <div className="flex min-h-11 min-w-0 flex-1 items-end rounded-xl bg-white px-3 py-1.5 shadow-sm">
                                            <textarea
                                                value={draft}
                                                onChange={(event) => setDraft(event.target.value)}
                                                onKeyDown={(event) => {
                                                    if (
                                                        event.key === "Enter" &&
                                                        !event.shiftKey &&
                                                        !event.nativeEvent.isComposing
                                                    ) {
                                                        event.preventDefault();
                                                        void sendReply();
                                                    }
                                                }}
                                                maxLength={4096}
                                                rows={1}
                                                placeholder="Type a message"
                                                className="min-h-8 max-h-32 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-1.5 text-sm leading-5 outline-none placeholder:text-gray-500 [field-sizing:content]"
                                            />
                                        </div>
                                    ) : (
                                        <div className="min-w-0 flex-1" />
                                    )}

                                    <button
                                        type="submit"
                                        disabled={
                                            sending ||
                                            (messageMode === "template"
                                                ? !selectedTemplate ||
                                                templateParameters.length !== templateVariableCount ||
                                                templateParameters.some((value) => !value.trim())
                                                : !draft.trim())
                                        }
                                        title="Send message"
                                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white transition hover:bg-[#006e5b] disabled:cursor-not-allowed disabled:bg-gray-300"
                                    >
                                        {sending ? (
                                            <LoaderCircle size={19} className="animate-spin" />
                                        ) : (
                                            <Send size={19} />
                                        )}
                                    </button>

                                </div>

                            </form>
                        </>
                    ) : (
                        <div className="flex flex-1 flex-col items-center justify-center bg-[#f7f9fa] px-6 text-center">
                            <div className="mb-5 flex size-20 items-center justify-center rounded-full bg-[#e4f5ed] text-[#008069]">
                                <MessageCircle size={40} strokeWidth={1.3} />
                            </div>

                            <h2 className="text-xl font-light text-[#41525d]">
                                WhatsApp Inbox
                            </h2>

                            <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                                Chat dekhne aur message bhejne ke liye left side se
                                conversation select karein.
                            </p>
                        </div>
                    )}
                </div>
            </section>
        </main>
    );
}
