
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
    AlertCircle,
    ArrowLeft,
    BarChart3,
    CheckCircle2,
    Eye,
    MessageCircle,
    RefreshCw,
    Send,
    Users,
    XCircle,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import PermissionGuard from "@/app/components/admin/PermissionGuard";

type Campaign = {
    id: string;
    template_id: string | null;
    name: string;
    status: string;
    total_recipients: number | null;
    accepted_count: number | null;
    delivered_count: number | null;
    read_count: number | null;
    failed_count: number | null;
    estimated_cost: number | null;
    created_at: string;
    started_at: string | null;
    completed_at: string | null;
};
type TemplateComponent = {
    type?: string;
    text?: string;
    format?: string;
    buttons?: {
        type?: string;
        text?: string;
    }[];
};
type Recipient = {
    id: string;
    campaign_id: string;
    contact_id: string;
    status: string;
    message_id: string | null;
    error_code: string | null;
    error_message: string | null;
    attempts: number | null;
    sent_at: string | null;
    delivered_at: string | null;
    read_at: string | null;
    created_at: string;
};

type ContactInfo = {
    id: string;
    name: string | null;
    phone_number: string | null;
};
type InboundReply = {
    phone_number: string;
    message_text: string | null;
    received_at: string;
};
type MessageLog = {
    message_id: string | null;
    status: string | null;
    error_code: string | null;
    error_message: string | null;
    event_at: string;
    created_at: string;
};
type BotAnalysisRow = {
    bot_name: string;
    parent_node_id: string | null;
    parent_button_id: string | null;
    parent_button_name: string | null;
    node_id: string;
    question: string;
    button_id: string;
    button_name: string;
    next_node_id: string | null;
    has_child_buttons: boolean;
    total_clicks: number;
    unique_users: number;
};

type BotClickUser = {
    inbound_id: string;
    recipient_id: string;
    phone_number: string;
    message_text: string | null;
    received_at: string;
    bot_name: string;
    parent_node_id: string | null;
    parent_button_id: string | null;
    parent_button_name: string | null;
    node_id: string;
    question: string;
    button_id: string;
    button_name: string;
    next_node_id: string | null;
};
type BotSummary = {
    total_clicks: number;
    unique_users: number;
};

type DeliveredContact = {
    id: string;
    phone_number: string | null;
};
type DeliveryStatus =
    | "read"
    | "delivered"
    | "failed"
    | "sent"
    | "accepted"
    | "pending"
    | "unknown";

type RecipientView = Recipient & {
    finalStatus: DeliveryStatus;
    finalError: string;
};

type SortKey =
    | "name"
    | "phone_number"
    | "last_reply"
    | "finalStatus"
    | "sent_at";

function formatDate(value: string | null | undefined) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function number(value: number | null | undefined) {
    return Number(value ?? 0).toLocaleString("en-IN");
}

function percent(value: number, total: number) {
    if (!total) return "0.0%";
    return `${((value / total) * 100).toFixed(1)}%`;
}

function normalizeStatus(value: string | null | undefined): DeliveryStatus {
    const status = (value ?? "").toLowerCase().trim();

    if (status === "read") return "read";
    if (status === "delivered") return "delivered";
    if (status === "failed") return "failed";
    if (status === "sent") return "sent";
    if (status === "accepted") return "accepted";

    if (
        status === "queued" ||
        status === "sending" ||
        status === "skipped"
    ) {
        return "pending";
    }

    return "unknown";
}

function resolveStatus(
    recipient: Recipient,
    logs: MessageLog[]
): { status: DeliveryStatus; error: string } {
    const usableLogs = logs.filter(
        (log) => log.status && log.status.toLowerCase() !== "status"
    );

    const statuses = usableLogs.map((log) => normalizeStatus(log.status));

    let finalStatus: DeliveryStatus;

    if (statuses.includes("read")) {
        finalStatus = "read";
    } else if (statuses.includes("delivered")) {
        finalStatus = "delivered";
    } else if (statuses.includes("failed")) {
        finalStatus = "failed";
    } else if (statuses.includes("sent")) {
        finalStatus = "sent";
    } else if (statuses.includes("accepted")) {
        finalStatus = "accepted";
    } else {
        finalStatus = normalizeStatus(recipient.status);
    }

    const errorLog = [...usableLogs]
        .filter((log) => log.error_message || log.error_code)
        .sort(
            (a, b) =>
                new Date(b.event_at).getTime() - new Date(a.event_at).getTime()
        )[0];

    return {
        status: finalStatus,
        error:
            errorLog?.error_message ||
            errorLog?.error_code ||
            recipient.error_message ||
            recipient.error_code ||
            "",
    };
}

function StatusBadge({ status }: { status: string }) {
    const styles: Record<string, string> = {
        read: "bg-purple-100 text-purple-800",
        delivered: "bg-green-100 text-green-800",
        sent: "bg-blue-100 text-blue-800",
        accepted: "bg-sky-100 text-sky-800",
        failed: "bg-red-100 text-red-800",
        completed: "bg-green-100 text-green-800",
        running: "bg-blue-100 text-blue-800",
        queued: "bg-amber-100 text-amber-800",
        paused: "bg-amber-100 text-amber-800",
        cancelled: "bg-gray-100 text-gray-700",
        draft: "bg-gray-100 text-gray-700",
        pending: "bg-amber-100 text-amber-800",
        unknown: "bg-gray-100 text-gray-700",
    };

    return (
        <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status.toLowerCase()] ?? "bg-gray-100 text-gray-700"
                }`}
        >
            {status || "Unknown"}
        </span>
    );
}

function MetricCard({
    title,
    value,
    subtitle,
    icon,
}: {
    title: string;
    value: string;
    subtitle?: string;
    icon: React.ReactNode;
}) {
    return (
        <div className="rounded-xl border bg-white p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm text-gray-500">{title}</p>
                    <p className="mt-2 break-words text-2xl font-bold text-gray-900">
                        {value}
                    </p>
                    {subtitle && <p className="mt-1 text-xs text-gray-500">{subtitle}</p>}
                </div>
                <div className="rounded-lg bg-green-50 p-2 text-green-700">
                    {icon}
                </div>
            </div>
        </div>
    );
}


function ResultAnalysisSection({
    rows,
    clickUsers,
    deliveredPhones,
    onSendToInbox,
    templateBody,
}: {
    rows: BotAnalysisRow[];
    clickUsers: BotClickUser[];
    deliveredPhones: string[];
    onSendToInbox: (phones: string[]) => void;
    templateBody: string;
}) {
    const [navigationStack, setNavigationStack] = useState<
        {
            nodeId: string;
            parentButtonId: string;
            basePhones: string[];
        }[]
    >([]);

    const deliveredSet = new Set(
        deliveredPhones.map((phone) => phone.replace(/\D/g, "")).filter(Boolean)
    );

    const rowsByNode = new Map<string, BotAnalysisRow[]>();

    rows.forEach((row) => {
        const current = rowsByNode.get(row.node_id) ?? [];
        current.push(row);
        rowsByNode.set(row.node_id, current);
    });

    const allNodeIds = Array.from(rowsByNode.keys());

    const childNodeIds = new Set(
        rows
            .map((row) => row.next_node_id)
            .filter((id): id is string => Boolean(id))
    );

    const rootNodeIds = allNodeIds.filter((id) => !childNodeIds.has(id));

    const uniqueDelivered = (phones: string[]) =>
        Array.from(
            new Map(
                phones
                    .map((phone) => [
                        phone.replace(/\D/g, ""),
                        phone,
                    ] as const)
                    .filter(
                        ([normalized]) =>
                            Boolean(normalized) && deliveredSet.has(normalized)
                    )
            ).values()
        );

    const activeLevel = navigationStack[navigationStack.length - 1];

    const visibleNodeIds = activeLevel
        ? [activeLevel.nodeId]
        : rootNodeIds.length
            ? rootNodeIds
            : allNodeIds;

    const renderNode = (
        nodeId: string,
        parentButtonId: string | null,
        basePhones: string[]
    ) => {
        const nodeRows = (rowsByNode.get(nodeId) ?? []).filter(
            (row) => row.parent_button_id === parentButtonId
        );

        if (nodeRows.length === 0) return null;



        const eligibleBasePhones = uniqueDelivered(basePhones);

        const eligibleBaseSet = new Set(
            eligibleBasePhones.map((phone) => phone.replace(/\D/g, ""))
        );

        const answeredPhones = new Set(
            clickUsers
                .filter(
                    (user) =>
                        user.node_id === nodeId &&
                        user.parent_button_id === parentButtonId &&
                        deliveredSet.has(user.phone_number.replace(/\D/g, "")) &&
                        eligibleBaseSet.has(user.phone_number.replace(/\D/g, ""))
                )
                .map((user) => user.phone_number.replace(/\D/g, ""))
        );

        const notRepliedPhones = eligibleBasePhones.filter(
            (phone) => !answeredPhones.has(phone.replace(/\D/g, ""))
        );

        const buttonColumns = nodeRows.map((row) => {
            const pathKey = `${parentButtonId ?? "root"}:${nodeId}:${row.button_id}`;

            const clickedUsers = clickUsers.filter(
                (user) =>
                    user.node_id === row.node_id &&
                    user.button_id === row.button_id &&
                    user.parent_button_id === row.parent_button_id &&
                    deliveredSet.has(user.phone_number.replace(/\D/g, "")) &&
                    eligibleBaseSet.has(user.phone_number.replace(/\D/g, ""))
            );

            const uniquePhones = Array.from(
                new Map(
                    clickedUsers
                        .filter((user) => user.phone_number?.trim())
                        .map((user) => [
                            user.phone_number.replace(/\D/g, ""),
                            user.phone_number,
                        ] as const)
                ).values()
            );

            return { row, pathKey, uniquePhones };
        });

        return (
            <div
                key={`${parentButtonId ?? "root"}-${nodeId}`}
                className="space-y-3"
            >


                <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-max table-fixed text-left text-sm">
                            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                <tr>
                                    {buttonColumns.map(
                                        ({ row, pathKey, uniquePhones }) => (
                                            <th
                                                key={pathKey}
                                                className="w-64 min-w-64 border-b border-r border-gray-200 px-3 py-3 align-top"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (
                                                                !row.has_child_buttons ||
                                                                !row.next_node_id
                                                            ) {
                                                                return;
                                                            }

                                                            setNavigationStack(
                                                                (current) => [
                                                                    ...current,
                                                                    {
                                                                        nodeId: row.next_node_id!,
                                                                        parentButtonId:
                                                                            row.button_id,
                                                                        basePhones:
                                                                            uniquePhones,
                                                                    },
                                                                ]
                                                            );
                                                        }}
                                                        disabled={
                                                            !row.has_child_buttons ||
                                                            !row.next_node_id
                                                        }
                                                        className="flex min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-gray-800 enabled:hover:text-green-700 disabled:cursor-default"
                                                        title={row.button_name}
                                                    >
                                                        <span className="break-words">
                                                            {row.button_name ||
                                                                "Unnamed Button"}
                                                        </span>

                                                        {row.has_child_buttons &&
                                                            row.next_node_id && (
                                                                <span className="shrink-0 text-green-700">
                                                                    ›
                                                                </span>
                                                            )}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            onSendToInbox(
                                                                uniquePhones
                                                            )
                                                        }
                                                        disabled={
                                                            uniquePhones.length ===
                                                            0
                                                        }
                                                        title="Send users to WhatsApp Inbox"
                                                        aria-label={`WhatsApp ${row.button_name}`}
                                                        className="shrink-0 rounded p-1 text-[#008069] hover:bg-green-50 disabled:opacity-40"
                                                    >
                                                        <MessageCircle size={16} />
                                                    </button>
                                                </div>

                                                <div className="mt-1 text-xs text-gray-500">
                                                    {number(uniquePhones.length)}{" "}
                                                    users
                                                </div>
                                            </th>
                                        )
                                    )}

                                    <th className="w-64 min-w-64 border-b px-3 py-3 align-top">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-orange-800">
                                                Not Replied
                                            </span>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onSendToInbox(
                                                        notRepliedPhones
                                                    )
                                                }
                                                disabled={
                                                    notRepliedPhones.length === 0
                                                }
                                                title="Send Not Replied users to WhatsApp Inbox"
                                                aria-label="WhatsApp Not Replied users"
                                                className="shrink-0 rounded p-1 text-[#008069] hover:bg-green-50 disabled:opacity-40"
                                            >
                                                <MessageCircle size={16} />
                                            </button>
                                        </div>

                                        <div className="mt-1 text-xs text-gray-500">
                                            {number(notRepliedPhones.length)}{" "}
                                            users
                                        </div>
                                    </th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-gray-100">
                                <tr>
                                    {buttonColumns.map(
                                        ({ pathKey, uniquePhones }) => (
                                            <td
                                                key={`${pathKey}-users`}
                                                className="border-r p-2 align-top"
                                            >
                                                <div className="max-h-[360px] min-h-16 divide-y divide-gray-100 overflow-y-auto px-2 py-1">
                                                    {uniquePhones.length ===
                                                        0 ? (
                                                        <p className="py-3 text-center text-xs text-gray-400">
                                                            No users
                                                        </p>
                                                    ) : (
                                                        uniquePhones.map(
                                                            (phone) => (
                                                                <div
                                                                    key={`${pathKey}-${phone}`}
                                                                    className="break-all py-1 text-xs leading-5 text-gray-700"
                                                                >
                                                                    {phone}
                                                                </div>
                                                            )
                                                        )
                                                    )}
                                                </div>
                                            </td>
                                        )
                                    )}

                                    <td className="p-2 align-top">
                                        <div className="max-h-[360px] min-h-16 overflow-y-auto px-2 py-1">
                                            {notRepliedPhones.length === 0 ? (
                                                <p className="py-3 text-center text-xs text-gray-400">
                                                    No users
                                                </p>
                                            ) : (
                                                notRepliedPhones.map(
                                                    (phone) => (
                                                        <div
                                                            key={`not-replied-${nodeId}-${phone}`}
                                                            className="break-all py-1 text-xs leading-5 text-gray-700"
                                                        >
                                                            {phone}
                                                        </div>
                                                    )
                                                )
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        );
    };

    if (rows.length === 0) {
        return (
            <section className="rounded-xl border bg-white p-4 md:p-5">
                <h2 className="whitespace-pre-wrap text-base font-bold leading-7 text-gray-900">
                    {templateBody}
                </h2>
                <p className="mt-2 text-sm text-gray-500">
                    Is campaign ke liye button response data nahi mila.
                </p>
            </section>
        );
    }

    return (
        <section className="space-y-4 rounded-xl border bg-white p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                    {activeLevel && (
                        <button
                            type="button"
                            onClick={() =>
                                setNavigationStack((current) =>
                                    current.slice(0, -1)
                                )
                            }
                            className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                        >
                            ← Back
                        </button>
                    )}

                    <h2 className="whitespace-pre-wrap text-base font-bold leading-7 text-gray-900">
                        {activeLevel
                            ? (
                                rowsByNode.get(activeLevel.nodeId)?.find(
                                    (row) =>
                                        row.parent_button_id ===
                                        activeLevel.parentButtonId
                                )?.question || "Bot Question"
                            )
                            : templateBody}
                    </h2>
                </div>

                <span className="rounded-lg bg-green-50 px-3 py-2 text-xs font-semibold text-green-800">
                    Delivered users:{" "}
                    {number(uniqueDelivered(deliveredPhones).length)}
                </span>
            </div>

            {deliveredPhones.length === 0 ? (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    Delivered recipients nahi mile. Is campaign ke delivered_at
                    records check karein.
                </p>
            ) : (
                <div className="space-y-4">
                    {visibleNodeIds.map((nodeId) =>
                        renderNode(
                            nodeId,
                            activeLevel ? activeLevel.parentButtonId : null,
                            activeLevel
                                ? activeLevel.basePhones
                                : deliveredPhones
                        )
                    )}
                </div>
            )}
        </section>
    );
}

function CampaignDetailsContent() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const campaignId = params.id;
    const campaignIds = useMemo(() => {
    let decodedId = campaignId ?? "";

    try {
        decodedId = decodeURIComponent(decodedId);
    } catch {
        // Keep original value if decoding fails.
    }

    return Array.from(
        new Set(
            decodedId
                .split(",")
                .map((id) => id.trim())
                .filter(Boolean)
        )
    );
}, [campaignId]);

    const [campaign, setCampaign] = useState<Campaign | null>(null);
    const [templateName, setTemplateName] = useState("");
    const [templateComponents, setTemplateComponents] = useState<TemplateComponent[]>([]);
    const [botAnalysis, setBotAnalysis] = useState<BotAnalysisRow[]>([]);
    const [botSummary, setBotSummary] = useState<BotSummary>({
        total_clicks: 0,
        unique_users: 0,
    });
    const [botClickUsers, setBotClickUsers] = useState<BotClickUser[]>([]);
    const [deliveredPhones, setDeliveredPhones] = useState<string[]>([]);

    const [selectedBotButton, setSelectedBotButton] = useState<string | null>(null);
    const [recipientExpanded, setRecipientExpanded] = useState(false);
    const [recipientLoading, setRecipientLoading] = useState(false);
    const [recipientLoaded, setRecipientLoaded] = useState(false);
    const [recipients, setRecipients] = useState<RecipientView[]>([]);
    const [contactsById, setContactsById] = useState<
        Record<string, ContactInfo>
    >({});
    const [logs, setLogs] = useState<MessageLog[]>([]);
    const [lastRepliesByPhone, setLastRepliesByPhone] = useState<
        Record<string, InboundReply>
    >({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [sortKey, setSortKey] = useState<SortKey>("sent_at");
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(50);

    const templateBody =
        templateComponents.find(
            (component) => component.type?.toUpperCase() === "BODY"
        )?.text?.trim() || templateName || "Template Message";

    const handleSort = (key: SortKey) => {
        if (sortKey === key) {
            setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
        } else {
            setSortKey(key);
            setSortDirection("asc");
        }
    };
    useEffect(() => {
        setPage(1);
    }, [search, statusFilter, pageSize]);
    const loadRecipientDetails = useCallback(async () => {
        if (!campaignId || recipientLoaded || recipientLoading) return;

        setRecipientLoading(true);

        try {
            const { data: recipientData, error: recipientError } = await supabase
                .from("whatsapp_campaign_recipients")
                .select(
                    "id,campaign_id,contact_id,status,message_id,error_code,error_message,attempts,sent_at,delivered_at,read_at,created_at"
                )
                .in("campaign_id", campaignIds)
                .order("created_at", { ascending: true })
                .limit(5000);

            if (recipientError) throw recipientError;

            const recipientRows = (recipientData ?? []) as Recipient[];

            const contactIds = Array.from(
                new Set(
                    recipientRows
                        .map((row) => row.contact_id)
                        .filter((id): id is string => Boolean(id))
                )
            );

            const contactMap: Record<string, ContactInfo> = {};

            for (let i = 0; i < contactIds.length; i += 100) {
                const batch = contactIds.slice(i, i + 100);

                const { data: contactData, error: contactError } = await supabase
                    .from("whatsapp_contacts")
                    .select("id,name,phone_number")
                    .in("id", batch);

                if (contactError) throw contactError;

                for (const contact of (contactData ?? []) as ContactInfo[]) {
                    contactMap[contact.id] = contact;
                }
            }

            const phoneNumbers = Array.from(
                new Set(
                    Object.values(contactMap)
                        .map((contact) => contact.phone_number)
                        .filter((phone): phone is string => Boolean(phone))
                )
            );

            const repliesByPhone: Record<string, InboundReply> = {};

            for (let i = 0; i < phoneNumbers.length; i += 100) {
                const batch = phoneNumbers.slice(i, i + 100);

                const { data: inboundData, error: inboundError } = await supabase
                    .from("whatsapp_inbound_messages")
                    .select("phone_number,message_text,received_at")
                    .in("phone_number", batch)
                    .order("received_at", { ascending: false })
                    .limit(5000);

                if (inboundError) throw inboundError;

                for (const reply of (inboundData ?? []) as InboundReply[]) {
                    if (
                        reply.phone_number &&
                        !repliesByPhone[reply.phone_number]
                    ) {
                        repliesByPhone[reply.phone_number] = reply;
                    }
                }
            }

            const messageIds = Array.from(
                new Set(
                    recipientRows
                        .map((row) => row.message_id)
                        .filter((id): id is string => Boolean(id))
                )
            );

            let logRows: MessageLog[] = [];

            for (let i = 0; i < messageIds.length; i += 100) {
                const batch = messageIds.slice(i, i + 100);

                const { data: logData, error: logError } = await supabase
                    .from("whatsapp_message_logs")
                    .select(
                        "message_id,status,error_code,error_message,event_at,created_at"
                    )
                    .eq("direction", "outbound")
                    .in("message_id", batch)
                    .order("event_at", { ascending: false })
                    .limit(1000);

                if (logError) throw logError;

                logRows = logRows.concat((logData ?? []) as MessageLog[]);
            }

            const logsByMessage = new Map<string, MessageLog[]>();

            for (const log of logRows) {
                if (!log.message_id) continue;

                const current = logsByMessage.get(log.message_id) ?? [];
                current.push(log);
                logsByMessage.set(log.message_id, current);
            }

            const views: RecipientView[] = recipientRows.map((recipient) => {
                const relatedLogs = recipient.message_id
                    ? logsByMessage.get(recipient.message_id) ?? []
                    : [];

                const result = resolveStatus(recipient, relatedLogs);

                return {
                    ...recipient,
                    finalStatus: result.status,
                    finalError: result.error,
                };
            });

            setRecipients(views);
            setContactsById(contactMap);
            setLastRepliesByPhone(repliesByPhone);
            setLogs(logRows);
            setRecipientLoaded(true);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Recipient Details load nahi ho sake."
            );
        } finally {
            setRecipientLoading(false);
        }
    }, [campaignIds, recipientLoaded, recipientLoading]);

    const loadDetails = useCallback(async () => {
        if (campaignIds.length === 0) {
            setError("Campaign IDs URL mein nahi mili. Campaign History par jaakar campaigns select karein.");
            setLoading(false);
            return;
        }

        setLoading(true);
        setError("");

        try {
            const { data: campaignRows, error: campaignError } = await supabase
                .from("whatsapp_campaigns")
                .select(
                    "id,name,template_id,status,total_recipients,accepted_count,delivered_count,read_count,failed_count,estimated_cost,created_at,started_at,completed_at"
                )
                .in("id", campaignIds);

            if (campaignError) throw campaignError;

            const selectedCampaigns = (campaignRows ?? []) as Campaign[];

            if (selectedCampaigns.length !== campaignIds.length) {
                throw new Error("Kuch selected campaigns nahi mil paye. Campaign History se dobara select karein.");
            }

            const templateIds = Array.from(
                new Set(selectedCampaigns.map((item) => item.template_id))
            );

            if (templateIds.length !== 1) {
                throw new Error("Combined analysis ke liye sabhi selected campaigns ka template ek hi hona chahiye.");
            }

            const primaryCampaign = selectedCampaigns[0];

            const dateValues = (values: (string | null)[]) =>
                values.filter((value): value is string => Boolean(value));

            const startedDates = dateValues(selectedCampaigns.map((item) => item.started_at));
            const completedDates = dateValues(selectedCampaigns.map((item) => item.completed_at));

            const aggregateCampaign: Campaign = {
                ...primaryCampaign,
                id: campaignIds.join(","),
                name: `${selectedCampaigns.length} Campaigns Combined`,
                status: "Combined",
                total_recipients: selectedCampaigns.reduce((sum, item) => sum + Number(item.total_recipients ?? 0), 0),
                accepted_count: selectedCampaigns.reduce((sum, item) => sum + Number(item.accepted_count ?? 0), 0),
                delivered_count: selectedCampaigns.reduce((sum, item) => sum + Number(item.delivered_count ?? 0), 0),
                read_count: selectedCampaigns.reduce((sum, item) => sum + Number(item.read_count ?? 0), 0),
                failed_count: selectedCampaigns.reduce((sum, item) => sum + Number(item.failed_count ?? 0), 0),
                estimated_cost: selectedCampaigns.reduce((sum, item) => sum + Number(item.estimated_cost ?? 0), 0),
                created_at: selectedCampaigns
                    .map((item) => item.created_at)
                    .sort()[0],
                started_at: startedDates.sort()[0] ?? null,
                completed_at: completedDates.sort()[completedDates.length - 1] ?? null,
            };

            setCampaign(aggregateCampaign);
            setDeliveredPhones([]);
            setBotAnalysis([]);
            setBotClickUsers([]);
            setBotSummary({ total_clicks: 0, unique_users: 0 });

            // Collect delivered contacts from all selected campaigns.
            const deliveredContactIds = new Set<string>();
            const recipientBatchSize = 1000;

            for (let offset = 0; ; offset += recipientBatchSize) {
                const { data: deliveredRows, error: deliveredError } = await supabase
                    .from("whatsapp_campaign_recipients")
                    .select("contact_id")
                    .in("campaign_id", campaignIds)
                    .not("delivered_at", "is", null)
                    .order("created_at", { ascending: true })
                    .range(offset, offset + recipientBatchSize - 1);

                if (deliveredError) throw deliveredError;

                const batchRows = deliveredRows ?? [];

                batchRows.forEach((row) => {
                    if (row.contact_id) deliveredContactIds.add(row.contact_id as string);
                });

                if (batchRows.length < recipientBatchSize) break;
            }

            const deliveredPhoneSet = new Set<string>();
            const deliveredIds = Array.from(deliveredContactIds);

            for (let i = 0; i < deliveredIds.length; i += 100) {
                const batch = deliveredIds.slice(i, i + 100);

                const { data: deliveredContacts, error: deliveredContactsError } =
                    await supabase
                        .from("whatsapp_contacts")
                        .select("id,phone_number")
                        .in("id", batch);

                if (deliveredContactsError) throw deliveredContactsError;

                (deliveredContacts ?? []).forEach((contact) => {
                    const phone = (contact as DeliveredContact).phone_number?.trim();
                    if (phone) deliveredPhoneSet.add(phone);
                });
            }

            const allDeliveredPhones = Array.from(deliveredPhoneSet);
            setDeliveredPhones(allDeliveredPhones);

            // Load the common template once.
            setTemplateName("");
            setTemplateComponents([]);

            if (primaryCampaign.template_id) {
                const { data: templateData, error: templateError } = await supabase
                    .from("whatsapp_templates")
                    .select("template_name,components")
                    .eq("id", primaryCampaign.template_id)
                    .maybeSingle();

                if (templateError) throw templateError;

                if (templateData) {
                    setTemplateName(templateData.template_name ?? "");
                    setTemplateComponents(
                        Array.isArray(templateData.components)
                            ? (templateData.components as TemplateComponent[])
                            : []
                    );
                }
            }

            // Collect bot analysis and click users from every campaign.
            const allBotRows: BotAnalysisRow[] = [];
            const allClickUsers: BotClickUser[] = [];
            let totalClicks = 0;

            for (const id of campaignIds) {
                const { data: botData, error: botError } = await supabase.rpc(
                    "get_whatsapp_campaign_bot_path_analysis",
                    { p_campaign_id: id }
                );

                if (botError) throw botError;

                allBotRows.push(...((botData ?? []) as BotAnalysisRow[]));

                const { data: summaryData, error: summaryError } = await supabase.rpc(
                    "get_whatsapp_campaign_bot_summary",
                    { p_campaign_id: id }
                );

                if (summaryError) throw summaryError;

                totalClicks += Number(summaryData?.[0]?.total_clicks ?? 0);

                const { data: clickUserData, error: clickUserError } = await supabase.rpc(
                    "get_whatsapp_campaign_bot_path_click_users",
                    { p_campaign_id: id }
                );

                if (clickUserError) throw clickUserError;

                allClickUsers.push(...((clickUserData ?? []) as BotClickUser[]));
            }

            // Merge matching questions and buttons across campaigns.
            const mergedRows = new Map<string, BotAnalysisRow>();

            allBotRows.forEach((row) => {
                const key = [
                    row.node_id,
                    row.parent_button_id ?? "root",
                    row.button_id,
                ].join("::");

                const existing = mergedRows.get(key);

                if (existing) {
                    existing.total_clicks += Number(row.total_clicks ?? 0);
                    existing.has_child_buttons =
                        existing.has_child_buttons || row.has_child_buttons;
                } else {
                    mergedRows.set(key, { ...row });
                }
            });

            const uniqueClickUsers = Array.from(
                new Map(
                    allClickUsers.map((user) => [user.inbound_id, user])
                ).values()
            );

            // Calculate unique users across all selected campaigns.
            mergedRows.forEach((row) => {
                const phones = new Set(
                    uniqueClickUsers
                        .filter(
                            (user) =>
                                user.node_id === row.node_id &&
                                user.button_id === row.button_id &&
                                user.parent_button_id === row.parent_button_id
                        )
                        .map((user) => user.phone_number.replace(/\D/g, ""))
                        .filter(Boolean)
                );

                row.unique_users = phones.size;
            });

            const uniqueSummaryUsers = new Set(
                uniqueClickUsers
                    .map((user) => user.phone_number.replace(/\D/g, ""))
                    .filter(Boolean)
            );

            setBotAnalysis(Array.from(mergedRows.values()));
            setBotClickUsers(uniqueClickUsers);
            setBotSummary({
                total_clicks: totalClicks,
                unique_users: uniqueSummaryUsers.size,
            });

        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Combined campaign analysis load nahi ho saka."
            );

            setCampaign(null);
            setBotAnalysis([]);
            setBotClickUsers([]);
            setDeliveredPhones([]);
            setSelectedBotButton(null);
            setContactsById({});
            setLogs([]);
        } finally {
            setLoading(false);
        }
    }, [campaignIds]);


    useEffect(() => {
        void loadDetails();
    }, [loadDetails]);

    const counts = useMemo(() => ({
        total: Number(campaign?.total_recipients ?? 0),
        read: Number(campaign?.read_count ?? 0),
        delivered: Number(campaign?.delivered_count ?? 0),
        sent: 0,
        accepted: Number(campaign?.accepted_count ?? 0),
        failed: Number(campaign?.failed_count ?? 0),
        pending: 0,
        unknown: 0,
    }), [campaign]);

    const visibleRecipients = useMemo(() => {
        const term = search.trim().toLowerCase();

        const filtered = recipients.filter((recipient) => {
            const contact = contactsById[recipient.contact_id];

            const matchesStatus =
                statusFilter === "all" || recipient.finalStatus === statusFilter;

            const searchableText = [
                contact?.name ?? "",
                contact?.phone_number ?? "",
                recipient.contact_id,
                recipient.message_id ?? "",
                recipient.finalError,
                recipients,
                contactsById,
                statusFilter,
                recipient.error_code ?? "",
            ]
                .join(" ")
                .toLowerCase();

            return matchesStatus && (!term || searchableText.includes(term));
        });

        return [...filtered].sort((a, b) => {
            const contactA = contactsById[a.contact_id];
            const contactB = contactsById[b.contact_id];

            let valueA = "";
            let valueB = "";

            switch (sortKey) {
                case "name":
                    valueA = contactA?.name ?? "";
                    valueB = contactB?.name ?? "";
                    break;
                case "phone_number":
                    valueA = contactA?.phone_number ?? "";
                    valueB = contactB?.phone_number ?? "";
                    break;
                case "last_reply":
                    valueA =
                        lastRepliesByPhone[contactA?.phone_number ?? ""]?.message_text ?? "";
                    valueB =
                        lastRepliesByPhone[contactB?.phone_number ?? ""]?.message_text ?? "";
                    break;
                case "finalStatus":
                    valueA = a.finalStatus;
                    valueB = b.finalStatus;
                    break;
                case "sent_at":
                    valueA = a.sent_at ?? "";
                    valueB = b.sent_at ?? "";
                    break;
            }

            const comparison =
                sortKey === "sent_at"
                    ? (new Date(valueA).getTime() || 0) -
                    (new Date(valueB).getTime() || 0)
                    : valueA.localeCompare(valueB, undefined, {
                        numeric: sortKey === "phone_number",
                        sensitivity: "base",
                    });

            return sortDirection === "asc" ? comparison : -comparison;
        });
    }, [
        recipients,
        contactsById,
        statusFilter,
        lastRepliesByPhone,
        search,
        sortKey,
        sortDirection,
    ]);
    const totalPages = Math.max(1, Math.ceil(visibleRecipients.length / pageSize));

    const paginatedRecipients = visibleRecipients.slice(
        (page - 1) * pageSize,
        page * pageSize
    );


    const handleBotUsersClick = (
        pathKey: string,
        view: "users" | "clicks" | "pending"
    ) => {
        const selectionKey = `${pathKey}::${view}`;

        setSelectedBotButton((current) =>
            current === selectionKey ? null : selectionKey
        );
    };
    const handleSendBotUsersToInbox = (phones: string[]) => {
        const uniquePhones = [
            ...new Set(
                phones
                    .map((phone) => phone.replace(/\D/g, ""))
                    .filter(Boolean)
            ),
        ];

        if (uniquePhones.length === 0) return;

        sessionStorage.setItem(
            "ec_whatsapp_bot_analysis_phones",
            JSON.stringify(uniquePhones)
        );

        router.push("/admin/whatsapp/inbox?source=bot-analysis");
    };
    const sortLabel = (key: SortKey) =>
        sortKey === key ? (sortDirection === "asc" ? " ↑" : " ↓") : " ↕";

    return (
        <div className="space-y-6 p-4 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                    <button
                        type="button"
                        onClick={() => router.push("/admin/whatsapp/campaign-analysis")}
                        className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back
                    </button>

                    {campaign && (
                        <h1 className="text-2xl font-bold text-gray-900">
                            {campaign.name}
                        </h1>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => void loadDetails()}
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                >
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                </button>
            </div>

            {loading ? (
                <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
                    Campaign analysis load ho rahi hai...
                </div>
            ) : campaign ? (
                <>

                    <div className="overflow-x-auto rounded-xl border bg-white">
                        <div className="flex min-w-max divide-x divide-gray-200">
                            <div className="min-w-[150px] p-4">
                                <p className="text-xs text-gray-500">Started</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800">
                                    {formatDate(campaign.started_at)}
                                </p>
                            </div>

                            <div className="min-w-[150px] p-4">
                                <p className="text-xs text-gray-500">Completed</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800">
                                    {formatDate(campaign.completed_at)}
                                </p>
                            </div>

                            <div className="min-w-[110px] p-4">
                                <p className="text-xs text-gray-500">Status</p>
                                <div className="mt-2">
                                    <StatusBadge status={campaign.status} />
                                </div>
                            </div>
                            <div className="min-w-[130px] p-4">
                                <p className="text-xs text-gray-500">Recipients</p>
                                <p className="mt-1 text-xl font-bold text-gray-900">
                                    {number(counts.total)}
                                </p>
                            </div>

                            <div className="min-w-[110px] p-4">
                                <p className="text-xs text-gray-500">Failed</p>
                                <p className="mt-1 text-xl font-bold text-red-700">
                                    {number(counts.failed)}
                                    <span className="ml-1 text-xs font-medium">
                                        ({percent(counts.failed, counts.total)})
                                    </span>
                                </p>
                            </div>

                            <div className="min-w-[120px] p-4">
                                <p className="text-xs text-gray-500">Delivered</p>
                                <p className="mt-1 text-xl font-bold text-green-700">
                                    {number(counts.delivered)}
                                    <span className="ml-1 text-xs font-medium">
                                        ({percent(counts.delivered, counts.total)})
                                    </span>
                                </p>
                            </div>

                            <div className="min-w-[110px] p-4">
                                <p className="text-xs text-gray-500">Read</p>
                                <p className="mt-1 text-xl font-bold text-purple-700">
                                    {number(counts.read)}
                                    <span className="ml-1 text-xs font-medium">
                                        ({percent(counts.read, counts.total)})
                                    </span>
                                </p>
                            </div>

                            <div className="min-w-[150px] p-4">
                                <p className="text-xs text-gray-500">Cost (₹)</p>
                                <p className="mt-1 text-xl font-bold text-gray-900">
                                    ₹{Number(campaign.estimated_cost ?? 0).toFixed(2)}
                                </p>
                            </div>
                        </div>
                    </div>
                    <ResultAnalysisSection
                        rows={botAnalysis}
                        clickUsers={botClickUsers}
                        deliveredPhones={deliveredPhones}
                        onSendToInbox={handleSendBotUsersToInbox}
                        templateBody={templateBody}
                    />


                </>
            ) : (
                <div className="rounded-xl border bg-white p-8 text-center">
                    <p className="text-gray-700">Campaign nahi mila.</p>
                    <button
                        type="button"
                        onClick={() => router.push("/admin/whatsapp/campaign-analysis")}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm hover:bg-gray-50"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back to Campaign History
                    </button>
                </div>
            )}
        </div>
    );

}

export default function WhatsAppCampaignDetailsPage() {
    return (
        <PermissionGuard page="WhatsApp Campaign Analysis">
            <CampaignDetailsContent />
        </PermissionGuard>
    );
}
