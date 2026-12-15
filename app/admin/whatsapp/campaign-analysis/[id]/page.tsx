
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
    summary_total_clicks: number;
    summary_unique_users: number;
    eligible_users: number;
    replied_users: number;
    not_replied_users: number;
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
    templateBody,
    campaignIds,
    onSendToInbox,
    onSendToCampaign,
}: {
    rows: BotAnalysisRow[];
    templateBody: string;
    campaignIds: string[];
    onSendToInbox: (phones: string[]) => void;
    onSendToCampaign: (phones: string[]) => void;
}) {
    const [navigationStack, setNavigationStack] = useState<
        {
            nodeId: string;
            parentNodeId: string;
            parentButtonId: string;
        }[]
    >([]);

    const [phoneList, setPhoneList] = useState<{

        key: string;
        title: string;
        kind: "users" | "not_replied";
        row: BotAnalysisRow;
        phones: string[];
        totalCount: number;
        loading: boolean;
        error: string;
    } | null>(null);
    const [sendingKey, setSendingKey] = useState<string | null>(null);
    const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
    const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
    useEffect(() => {
        if (!openMenuKey) return;

        const handleOutsideClick = (event: MouseEvent) => {
            if (
                event.target instanceof Element &&
                !event.target.closest("[data-whatsapp-row-menu]")
            ) {
                setOpenMenuKey(null);
            }
        };

        document.addEventListener("mousedown", handleOutsideClick);

        return () => {
            document.removeEventListener("mousedown", handleOutsideClick);
        };
    }, [openMenuKey]);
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

    const rootNodeIds = allNodeIds.filter(
        (id) => !childNodeIds.has(id)
    );

    const activeLevel = navigationStack[navigationStack.length - 1];

    const visibleNodeIds = activeLevel
        ? [activeLevel.nodeId]
        : rootNodeIds.length
            ? rootNodeIds
            : allNodeIds;

    const getPathKey = (row: BotAnalysisRow) =>
        `${row.node_id}::${row.parent_node_id ?? "root"}::${row.parent_button_id ?? "root"}`;

    const loadPhonePage = async (
        row: BotAnalysisRow,
        kind: "users" | "not_replied",
        offset = 0,
        reset = false
    ) => {
        const key =
            kind === "users"
                ? `${getPathKey(row)}::users::${row.button_id}`
                : `${getPathKey(row)}::not_replied::all`;

        if (reset) {
            setPhoneList({
                key,
                title:
                    kind === "users"
                        ? row.button_name || "Users"
                        : "Not Replied",
                kind,
                row,
                phones: [],
                totalCount: 0,
                loading: true,
                error: "",
            });
        } else {
            setPhoneList((current) =>
                current
                    ? { ...current, loading: true, error: "" }
                    : current
            );
        }

        try {
            const rpcName =
                kind === "users"
                    ? "get_whatsapp_campaigns_bot_path_click_phones"
                    : "get_whatsapp_campaigns_bot_path_not_replied_phones";

            const rpcArgs =
                kind === "users"
                    ? {
                        p_campaign_ids: campaignIds,
                        p_node_id: row.node_id,
                        p_parent_node_id: row.parent_node_id,
                        p_parent_button_id: row.parent_button_id,
                        p_button_id: row.button_id,
                        p_limit: 50,
                        p_offset: offset,
                    }
                    : {
                        p_campaign_ids: campaignIds,
                        p_node_id: row.node_id,
                        p_parent_node_id: row.parent_node_id,
                        p_parent_button_id: row.parent_button_id,
                        p_limit: 50,
                        p_offset: offset,
                    };

            const { data, error } = await supabase.rpc(rpcName, rpcArgs);

            if (error) throw error;

            const result = (data ?? []) as {
                phone_number: string;
                total_count: number;
            }[];

            const newPhones = result
                .map((item) => item.phone_number)
                .filter(Boolean);

            const totalCount = Number(
                result[0]?.total_count ?? 0
            );

            setPhoneList((current) => {
                if (!current || current.key !== key) return current;

                return {
                    ...current,
                    phones: reset
                        ? newPhones
                        : [...current.phones, ...newPhones],
                    totalCount,
                    loading: false,
                    error: "",
                };
            });
        } catch (err) {
            setPhoneList((current) => {
                if (!current || current.key !== key) return current;

                return {
                    ...current,
                    loading: false,
                    error:
                        err instanceof Error
                            ? err.message
                            : "Phone numbers load nahi ho sake.",
                };
            });
        }
    };

    const renderPhoneList = (key: string) => {
        if (!phoneList || phoneList.key !== key) return null;

        return (
            <div className="mt-3 border-t border-gray-200 pt-3">
                <p className="mb-2 text-xs font-semibold text-gray-700">
                    {number(phoneList.totalCount)} Total
                </p>

                {phoneList.error && (
                    <p className="mb-2 text-xs text-red-600">
                        {phoneList.error}
                    </p>
                )}

                <div className="max-h-52 overflow-y-auto rounded border bg-white">
                    {phoneList.phones.map((phone, index) => (
                        <div
                            key={`${phone}-${index}`}
                            className="border-b px-2 py-2 text-xs last:border-b-0"
                        >
                            {phone}
                        </div>
                    ))}

                    {phoneList.loading && (
                        <p className="p-2 text-xs text-gray-500">
                            Loading...
                        </p>
                    )}

                    {!phoneList.loading &&
                        phoneList.phones.length === 0 &&
                        !phoneList.error && (
                            <p className="p-2 text-xs text-gray-500">
                                No numbers found.
                            </p>
                        )}
                </div>

                <div className="mt-2 space-y-2">
                    {!phoneList.loading &&
                        phoneList.phones.length < phoneList.totalCount && (
                            <button
                                type="button"
                                onClick={() =>
                                    void loadPhonePage(
                                        phoneList.row,
                                        phoneList.kind,
                                        phoneList.phones.length
                                    )
                                }
                                className="text-xs font-semibold text-blue-700 hover:underline"
                            >
                                Load More (50)
                            </button>
                        )}


                </div>
            </div>
        );
    };
    const sendAllToInbox = async () => {
        if (!phoneList) return;

        const { row, kind } = phoneList;
        const allPhones: string[] = [];
        let offset = 0;
        let totalCount = phoneList.totalCount;

        setPhoneList((current) =>
            current ? { ...current, loading: true, error: "" } : current
        );

        try {
            while (offset < totalCount || offset === 0) {
                const rpcName =
                    kind === "users"
                        ? "get_whatsapp_campaigns_bot_path_click_phones"
                        : "get_whatsapp_campaigns_bot_path_not_replied_phones";

                const rpcArgs =
                    kind === "users"
                        ? {
                            p_campaign_ids: campaignIds,
                            p_node_id: row.node_id,
                            p_parent_node_id: row.parent_node_id,
                            p_parent_button_id: row.parent_button_id,
                            p_button_id: row.button_id,
                            p_limit: 100,
                            p_offset: offset,
                        }
                        : {
                            p_campaign_ids: campaignIds,
                            p_node_id: row.node_id,
                            p_parent_node_id: row.parent_node_id,
                            p_parent_button_id: row.parent_button_id,
                            p_limit: 100,
                            p_offset: offset,
                        };

                const { data, error } = await supabase.rpc(rpcName, rpcArgs);

                if (error) throw error;

                const result = (data ?? []) as {
                    phone_number: string;
                    total_count: number;
                }[];

                if (offset === 0) {
                    totalCount = Number(result[0]?.total_count ?? 0);
                }

                allPhones.push(
                    ...result.map((item) => item.phone_number).filter(Boolean)
                );

                if (result.length === 0) break;

                offset += result.length;

                if (offset >= totalCount) break;
            }

            onSendToInbox(Array.from(new Set(allPhones)));
        } catch (err) {
            setPhoneList((current) =>
                current
                    ? {
                        ...current,
                        loading: false,
                        error:
                            err instanceof Error
                                ? err.message
                                : "Inbox ke liye numbers load nahi ho sake.",
                    }
                    : current
            );
        }
    };
    const sendRowToDestination = async (
        row: BotAnalysisRow,
        kind: "users" | "not_replied",
        destination: "inbox" | "campaign"
    ) => {
        const key =
            kind === "users"
                ? `${getPathKey(row)}::users::${row.button_id}`
                : `${getPathKey(row)}::not_replied::all`;

        if (sendingKey) return;

        setSendingKey(key);

        try {
            const allPhones: string[] = [];
            let offset = 0;
            let totalCount = 0;

            while (offset === 0 || offset < totalCount) {
                const rpcName =
                    kind === "users"
                        ? "get_whatsapp_campaigns_bot_path_click_phones"
                        : "get_whatsapp_campaigns_bot_path_not_replied_phones";

                const rpcArgs =
                    kind === "users"
                        ? {
                            p_campaign_ids: campaignIds,
                            p_node_id: row.node_id,
                            p_parent_node_id: row.parent_node_id,
                            p_parent_button_id: row.parent_button_id,
                            p_button_id: row.button_id,
                            p_limit: 100,
                            p_offset: offset,
                        }
                        : {
                            p_campaign_ids: campaignIds,
                            p_node_id: row.node_id,
                            p_parent_node_id: row.parent_node_id,
                            p_parent_button_id: row.parent_button_id,
                            p_limit: 100,
                            p_offset: offset,
                        };

                const { data, error } = await supabase.rpc(rpcName, rpcArgs);

                if (error) throw error;

                const result = (data ?? []) as {
                    phone_number: string;
                    total_count: number;
                }[];

                if (offset === 0) {
                    totalCount = Number(result[0]?.total_count ?? 0);
                }

                allPhones.push(
                    ...result.map((item) => item.phone_number).filter(Boolean)
                );

                if (result.length === 0) break;

                offset += result.length;
            }

            const uniquePhones = Array.from(new Set(allPhones));

            if (uniquePhones.length > 0) {
                if (destination === "inbox") {
                    onSendToInbox(uniquePhones);
                } else {
                    onSendToCampaign(uniquePhones);
                }
            } else {
                window.alert("Is selection mein koi mobile number nahi mila.");
            }
        } catch (err) {
            console.error("Send numbers failed:", err);
            window.alert(
                err instanceof Error
                    ? err.message
                    : "Numbers load nahi ho sake."
            );
        } finally {
            setSendingKey(null);
            setOpenMenuKey(null);
        }
    };
    const renderNode = (
        nodeId: string,
        parentNodeId: string | null,
        parentButtonId: string | null
    ) => {
        const nodeRows = (rowsByNode.get(nodeId) ?? []).filter(
            (row) =>
                row.parent_node_id === parentNodeId &&
                row.parent_button_id === parentButtonId
        );

        if (nodeRows.length === 0) return null;

        const notRepliedKey = `${getPathKey(nodeRows[0])}::not_replied::all`;

        return (
            <section
                key={`${parentNodeId ?? "root"}-${parentButtonId ?? "root"}-${nodeId}`}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white"
            >
                <div className="overflow-x-auto">
                    <table className="w-full min-w-max table-fixed text-left text-sm">
                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                            <tr>
                                {nodeRows.map((row) => (
                                    <th
                                        key={row.button_id}
                                        className="w-64 min-w-64 border-b border-r border-gray-200 px-3 py-3 align-top"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (
                                                    !row.has_child_buttons ||
                                                    !row.next_node_id
                                                ) return;

                                                setPhoneList(null);
                                                setNavigationStack((current) => [
                                                    ...current,
                                                    {
                                                        nodeId: row.next_node_id!,
                                                        parentNodeId: row.node_id,
                                                        parentButtonId: row.button_id,
                                                    },
                                                ]);
                                            }}
                                            disabled={
                                                !row.has_child_buttons ||
                                                !row.next_node_id
                                            }
                                            className="flex min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-gray-800 enabled:hover:text-green-700 disabled:cursor-default"
                                            title={row.button_name}
                                        >
                                            <span className="break-words">
                                                {row.button_name || "Unnamed Button"}
                                            </span>

                                            {row.has_child_buttons &&
                                                row.next_node_id && (
                                                    <span className="shrink-0 text-green-700">
                                                        ›
                                                    </span>
                                                )}
                                        </button>

                                        <div className="mt-2 flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 text-xs">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        void loadPhonePage(row, "users", 0, true)
                                                    }
                                                    className="font-semibold text-blue-700 hover:underline"
                                                >
                                                    {number(row.unique_users)} Users
                                                </button>

                                                <span className="text-gray-400">|</span>

                                                <span className="text-gray-500">
                                                    {number(row.total_clicks)} Clicks
                                                </span>
                                            </div>

                                            <div
                                                className="relative shrink-0"
                                                data-whatsapp-row-menu
                                            >
                                                <button
                                                    type="button"
                                                    title="WhatsApp Actions"
                                                    aria-label="WhatsApp Actions"
                                                    disabled={sendingKey !== null}
                                                    onClick={(event) => {
                                                        const key = `${getPathKey(row)}::users::${row.button_id}`;

                                                        if (openMenuKey === key) {
                                                            setOpenMenuKey(null);
                                                            return;
                                                        }

                                                        const rect = event.currentTarget.getBoundingClientRect();

                                                        setMenuPosition({
                                                            top: rect.bottom + 6,
                                                            left: Math.max(8, rect.right - 180),
                                                        });

                                                        setOpenMenuKey(key);
                                                    }}
                                                    className="rounded-md p-1.5 text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                >
                                                    {sendingKey ===
                                                        `${getPathKey(row)}::users::${row.button_id}` ? (
                                                        <RefreshCw className="h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <MessageCircle className="h-4 w-4" />
                                                    )}
                                                </button>

                                                {openMenuKey ===
                                                    `${getPathKey(row)}::users::${row.button_id}` && (
                                                        <div
                                                            className="fixed z-[9999] w-44 rounded-lg border border-gray-200 bg-white p-1.5 shadow-xl"
                                                            style={{
                                                                top: menuPosition.top,
                                                                left: menuPosition.left,
                                                            }}
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void sendRowToDestination(
                                                                        row,
                                                                        "users",
                                                                        "inbox"
                                                                    )
                                                                }
                                                                className="w-full rounded-md px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-green-50 hover:text-green-700"
                                                            >
                                                                Open Inbox
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void sendRowToDestination(
                                                                        row,
                                                                        "users",
                                                                        "campaign"
                                                                    )
                                                                }
                                                                className="w-full rounded-md px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-green-50 hover:text-green-700"
                                                            >
                                                                Make New Campaign
                                                            </button>
                                                        </div>
                                                    )}
                                            </div>
                                        </div>

                                        {renderPhoneList(
                                            `${getPathKey(row)}::users::${row.button_id}`
                                        )}
                                    </th>
                                ))}

                                <th className="w-48 min-w-48 border-b border-gray-200 bg-orange-50 px-3 py-3 align-top">
                                    <div className="text-sm font-semibold text-orange-800">
                                        Not Replied
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void loadPhonePage(
                                                nodeRows[0],
                                                "not_replied",
                                                0,
                                                true
                                            )
                                        }
                                        className="mt-2 text-xs font-semibold text-orange-800 hover:underline"
                                    >
                                        {number(nodeRows[0]?.not_replied_users ?? 0)} Users
                                    </button>

                                    {renderPhoneList(
                                        `${getPathKey(nodeRows[0])}::not_replied::all`
                                    )}
                                </th>
                            </tr>
                        </thead>
                    </table>
                </div>


            </section>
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
                <div className="flex h-28 min-h-28 min-w-0 items-start gap-3">
                    {activeLevel && (
                        <button
                            type="button"
                            onClick={() => {
                                setPhoneList(null);
                                setNavigationStack((current) =>
                                    current.slice(0, -1)
                                );
                            }}
                            className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                        >
                            ← Back
                        </button>
                    )}

                    <h2 className="h-full min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap pr-2 text-base font-bold leading-7 text-gray-900">
                        {activeLevel
                            ? (
                                rowsByNode.get(activeLevel.nodeId)?.find(
                                    (row) =>
                                        row.parent_node_id === activeLevel.parentNodeId &&
                                        row.parent_button_id === activeLevel.parentButtonId
                                )?.question || "Bot Question"
                            )
                            : templateBody}
                    </h2>
                </div>


            </div>

            <div className="space-y-4">
                {visibleNodeIds.map((nodeId) =>
                    renderNode(
                        nodeId,
                        activeLevel?.parentNodeId ?? null,
                        activeLevel?.parentButtonId ?? null
                    )
                )}
            </div>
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

            // Load the common template once.
            setTemplateName("");
            setTemplateComponents([]);

            if (primaryCampaign.template_id) {
                const { data: templateData, error: templateError } =
                    await supabase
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

            // Load combined delivered-user analysis without phone numbers.
            const { data: botData, error: botError } = await supabase.rpc(
                "get_whatsapp_campaigns_bot_path_analysis_with_not_replied",
                {
                    p_campaign_ids: campaignIds,
                }
            );
            if (botError) throw botError;

            const botRows = (botData ?? []) as (
                BotAnalysisRow & {
                    summary_total_clicks: number;
                    summary_unique_users: number;
                }
            )[];

            setBotAnalysis(botRows);

            // Do not download phone numbers or individual click-user records.
            setBotClickUsers([]);
            setDeliveredPhones([]);

            setBotSummary({
                total_clicks: Number(
                    botRows[0]?.summary_total_clicks ?? 0
                ),
                unique_users: Number(
                    botRows[0]?.summary_unique_users ?? 0
                ),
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

    const handleSendBotUsersToCampaign = (phones: string[]) => {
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

        router.push("/admin/whatsapp");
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
                        templateBody={templateBody}
                        campaignIds={campaignIds}
                        onSendToInbox={handleSendBotUsersToInbox}
                        onSendToCampaign={handleSendBotUsersToCampaign}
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
