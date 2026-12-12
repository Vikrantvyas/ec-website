
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
    Search,
    RefreshCw,
    BarChart3,
    Users,
    MessageCircle,
    Copy,
    Download,
    ChevronDown,
    Check,
    Loader2,
    CalendarDays,
    Send,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import PermissionGuard from "@/app/components/admin/PermissionGuard";

type Campaign = {
    id: string;
    name: string;
    template_id: string | null;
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

type BotRow = {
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

type BotUser = {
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

type CampaignResult = {
    campaign: Campaign;
    rows: BotRow[];
    users: BotUser[];
    totalClicks: number;
    uniqueUsers: number;
};

type AnswerGroup = {
    key: string;
    question: string;
    answer: string;
    users: BotUser[];
    phones: string[];
    campaigns: string[];
};

const PAGE_SIZE = 50;

function fmt(value: number | null | undefined) {
    return Number(value ?? 0).toLocaleString("en-IN");
}

function dateFmt(value: string | null | undefined) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function uniquePhones(users: BotUser[]) {
    return Array.from(
        new Set(
            users
                .map((user) => user.phone_number?.trim())
                .filter((phone): phone is string => Boolean(phone))
        )
    );
}

function exportCsv(filename: string, rows: string[][]) {
    const csv = rows
        .map((row) =>
            row
                .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
                .join(",")
        )
        .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

function Status({ value }: { value: string }) {
    const status = (value || "unknown").toLowerCase();

    const colors: Record<string, string> = {
        completed: "bg-green-100 text-green-700",
        running: "bg-blue-100 text-blue-700",
        queued: "bg-amber-100 text-amber-700",
        paused: "bg-orange-100 text-orange-700",
        failed: "bg-red-100 text-red-700",
        cancelled: "bg-gray-100 text-gray-600",
        draft: "bg-gray-100 text-gray-600",
    };

    return (
        <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                colors[status] ?? "bg-gray-100 text-gray-600"
            }`}
        >
            {value || "Unknown"}
        </span>
    );
}

function Metric({
    label,
    value,
    color = "text-gray-900",
}: {
    label: string;
    value: string;
    color?: string;
}) {
    return (
        <div className="rounded-xl border bg-white p-4">
            <p className="text-xs text-gray-500">{label}</p>
            <p className={`mt-2 text-2xl font-bold ${color}`}>{value}</p>
        </div>
    );
}

function CampaignRecordsContent() {
    const router = useRouter();

    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [activeCampaignId, setActiveCampaignId] = useState<string | null>(
        null
    );

    const [campaignSearch, setCampaignSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [loadingCampaigns, setLoadingCampaigns] = useState(false);

    const [results, setResults] = useState<CampaignResult[]>([]);
    const [loadingRecords, setLoadingRecords] = useState(false);
    const [error, setError] = useState("");

    const [selectedQuestion, setSelectedQuestion] = useState("all");
    const [answerSearch, setAnswerSearch] = useState("");
    const [phoneSearch, setPhoneSearch] = useState("");
    const [expandedAnswers, setExpandedAnswers] = useState<string[]>([]);
    const [page, setPage] = useState(1);

    const loadCampaigns = useCallback(
        async (reset = false) => {
            if (loadingCampaigns) return;

            setLoadingCampaigns(true);
            setError("");

            try {
                const start = reset ? 0 : offset;

                const { data, error: queryError } = await supabase
                    .from("whatsapp_campaigns")
                    .select(
                        "id,name,template_id,status,total_recipients,accepted_count,delivered_count,read_count,failed_count,estimated_cost,created_at,started_at,completed_at"
                    )
                    .order("created_at", { ascending: false })
                    .range(start, start + PAGE_SIZE - 1);

                if (queryError) throw queryError;

                const rows = (data ?? []) as Campaign[];

                setCampaigns((current) => {
                    if (reset) return rows;

                    const existing = new Set(current.map((item) => item.id));

                    return [
                        ...current,
                        ...rows.filter((item) => !existing.has(item.id)),
                    ];
                });

                setOffset(start + rows.length);
                setHasMore(rows.length === PAGE_SIZE);

                if (reset) {
                    setSelectedIds([]);
                    setActiveCampaignId(null);
                    setResults([]);
                }
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Campaigns load nahi ho sake."
                );
            } finally {
                setLoadingCampaigns(false);
            }
        },
        [offset, loadingCampaigns]
    );

    useEffect(() => {
        void loadCampaigns(true);
        // Initial load only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const filteredCampaigns = useMemo(() => {
        const term = campaignSearch.trim().toLowerCase();

        return campaigns.filter((campaign) => {
            const matchesSearch =
                !term ||
                campaign.name.toLowerCase().includes(term) ||
                campaign.status.toLowerCase().includes(term);

            const created = campaign.created_at
                ? new Date(campaign.created_at).toISOString().slice(0, 10)
                : "";

            return (
                matchesSearch &&
                (!dateFrom || created >= dateFrom) &&
                (!dateTo || created <= dateTo)
            );
        });
    }, [campaigns, campaignSearch, dateFrom, dateTo]);

    const selectedCampaigns = useMemo(
        () => campaigns.filter((item) => selectedIds.includes(item.id)),
        [campaigns, selectedIds]
    );

    const activeCampaign = campaigns.find(
        (item) => item.id === activeCampaignId
    );

    function toggleCampaign(campaign: Campaign) {
        setActiveCampaignId(campaign.id);

        setSelectedIds((current) => {
            if (current.includes(campaign.id)) {
                const next = current.filter((id) => id !== campaign.id);

                if (next.length === 0) {
                    setResults([]);
                }

                return next;
            }

            return [...current, campaign.id];
        });
    }

    const runAnalysis = useCallback(async () => {
        if (!selectedIds.length || loadingRecords) return;

        setLoadingRecords(true);
        setError("");
        setResults([]);
        setSelectedQuestion("all");
        setExpandedAnswers([]);
        setPage(1);

        try {
            const selected = campaigns.filter((item) =>
                selectedIds.includes(item.id)
            );

            const nextResults: CampaignResult[] = [];

            // Existing RPCs accept one campaign ID.
            // Process one campaign at a time to avoid a large parallel load.
            for (const campaign of selected) {
                const { data: pathData, error: pathError } =
                    await supabase.rpc(
                        "get_whatsapp_campaign_bot_path_analysis",
                        { p_campaign_id: campaign.id }
                    );

                if (pathError) throw pathError;

                const { data: summaryData, error: summaryError } =
                    await supabase.rpc(
                        "get_whatsapp_campaign_bot_summary",
                        { p_campaign_id: campaign.id }
                    );

                if (summaryError) throw summaryError;

                const { data: usersData, error: usersError } =
                    await supabase.rpc(
                        "get_whatsapp_campaign_bot_path_click_users",
                        { p_campaign_id: campaign.id }
                    );

                if (usersError) throw usersError;

                const summary = Array.isArray(summaryData)
                    ? summaryData[0]
                    : summaryData;

                nextResults.push({
                    campaign,
                    rows: (pathData ?? []) as BotRow[],
                    users: (usersData ?? []) as BotUser[],
                    totalClicks: Number(summary?.total_clicks ?? 0),
                    uniqueUsers: Number(summary?.unique_users ?? 0),
                });
            }

            setResults(nextResults);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Campaign records load nahi ho sake."
            );
        } finally {
            setLoadingRecords(false);
        }
    }, [selectedIds, campaigns, loadingRecords]);

    const allUsers = useMemo(
        () => results.flatMap((item) => item.users),
        [results]
    );

    const allRows = useMemo(
        () => results.flatMap((item) => item.rows),
        [results]
    );

    const questions = useMemo(() => {
        const map = new Map<string, string>();

        allRows.forEach((row) => {
            if (row.question?.trim()) {
                map.set(row.question.trim(), row.question.trim());
            }
        });

        return Array.from(map.values());
    }, [allRows]);

    const answerGroups = useMemo(() => {
        const map = new Map<string, AnswerGroup>();

        allUsers.forEach((user) => {
            if (!user.phone_number?.trim()) return;

            const question = user.question?.trim() || "Other Question";

            if (
                selectedQuestion !== "all" &&
                question !== selectedQuestion
            ) {
                return;
            }

            const answer =
                user.button_name?.trim() ||
                user.message_text?.trim() ||
                "Unknown Answer";

            const key = `${question}::${user.button_id}::${answer}`;

            if (!map.has(key)) {
                map.set(key, {
                    key,
                    question,
                    answer,
                    users: [],
                    phones: [],
                    campaigns: [],
                });
            }

            const group = map.get(key)!;
            group.users.push(user);

            const campaign = results.find((item) =>
                item.users.some(
                    (record) => record.inbound_id === user.inbound_id
                )
            )?.campaign.name;

            if (campaign && !group.campaigns.includes(campaign)) {
                group.campaigns.push(campaign);
            }
        });

        return Array.from(map.values()).map((group) => ({
            ...group,
            phones: uniquePhones(group.users),
        }));
    }, [allUsers, selectedQuestion, results]);

    const visibleGroups = useMemo(() => {
        const answerTerm = answerSearch.trim().toLowerCase();
        const phoneTerm = phoneSearch.trim().toLowerCase();

        return answerGroups
            .map((group) => ({
                ...group,
                visiblePhones: group.phones.filter((phone) =>
                    phone.toLowerCase().includes(phoneTerm)
                ),
            }))
            .filter(
                (group) =>
                    (!answerTerm ||
                        group.question.toLowerCase().includes(answerTerm) ||
                        group.answer.toLowerCase().includes(answerTerm)) &&
                    group.visiblePhones.length > 0
            );
    }, [answerGroups, answerSearch, phoneSearch]);

    const totalClicks = results.reduce(
        (sum, item) => sum + item.totalClicks,
        0
    );

    const uniqueUsers = uniquePhones(allUsers).length;

    const totalRecipients = selectedCampaigns.reduce(
        (sum, item) => sum + Number(item.total_recipients ?? 0),
        0
    );

    const totalPages = Math.max(
        1,
        Math.ceil(visibleGroups.length / PAGE_SIZE)
    );

    const paginatedGroups = visibleGroups.slice(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE
    );

    useEffect(() => {
        setPage(1);
    }, [selectedQuestion, answerSearch, phoneSearch]);

    function toggleAnswer(key: string) {
        setExpandedAnswers((current) =>
            current.includes(key)
                ? current.filter((item) => item !== key)
                : [...current, key]
        );
    }

    async function copyNumbers(phones: string[]) {
        try {
            await navigator.clipboard.writeText(phones.join("\n"));
        } catch {
            setError("Numbers copy nahi ho sake.");
        }
    }

    function sendToInbox(phones: string[]) {
        const unique = Array.from(new Set(phones.filter(Boolean)));

        if (!unique.length) return;

        sessionStorage.setItem(
            "ec_whatsapp_bot_analysis_phones",
            JSON.stringify(unique)
        );

        router.push("/admin/whatsapp/inbox?source=bot-analysis");
    }

    function exportAnswers() {
        const rows: string[][] = [
            [
                "Question",
                "Answer",
                "Mobile Number",
                "Campaign",
                "Click Date",
            ],
        ];

        visibleGroups.forEach((group) => {
            group.users.forEach((user) => {
                if (!user.phone_number) return;

                const campaign = results.find((item) =>
                    item.users.some(
                        (record) => record.inbound_id === user.inbound_id
                    )
                )?.campaign.name;

                rows.push([
                    group.question,
                    group.answer,
                    user.phone_number,
                    campaign ?? "",
                    dateFmt(user.received_at),
                ]);
            });
        });

        exportCsv("campaign-answer-records.csv", rows);
    }

    function exportSummary() {
        const rows: string[][] = [
            [
                "Campaign",
                "Status",
                "Recipients",
                "Delivered",
                "Read",
                "Failed",
                "Bot Clicks",
                "Bot Unique Users",
            ],
        ];

        results.forEach((item) => {
            rows.push([
                item.campaign.name,
                item.campaign.status,
                String(item.campaign.total_recipients ?? 0),
                String(item.campaign.delivered_count ?? 0),
                String(item.campaign.read_count ?? 0),
                String(item.campaign.failed_count ?? 0),
                String(item.totalClicks),
                String(item.uniqueUsers),
            ]);
        });

        exportCsv("campaign-summary.csv", rows);
    }

    return (
        <div className="flex h-[calc(100vh-105px)] min-h-[650px] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            {/* Page Header */}
            <div className="flex shrink-0 items-center justify-between border-b bg-white px-4 py-3">
                <div className="flex items-center gap-3">
                    <div className="rounded-lg bg-green-50 p-2 text-green-700">
                        <BarChart3 className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="text-lg font-bold text-gray-900">
                            Campaign Records
                        </h1>
                        <p className="text-xs text-gray-500">
                            WhatsApp Campaign Bot Analysis
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => void loadCampaigns(true)}
                    disabled={loadingCampaigns}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
                >
                    <RefreshCw
                        className={`h-4 w-4 ${
                            loadingCampaigns ? "animate-spin" : ""
                        }`}
                    />
                    <span className="hidden sm:inline">Refresh</span>
                </button>
            </div>

            {error && (
                <div className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
                    {error}
                </div>
            )}

            {/* Inbox-style two-panel layout */}
            <div className="flex min-h-0 flex-1">
                {/* LEFT: Campaign sidebar */}
                <aside className="flex w-full shrink-0 flex-col border-r bg-white sm:w-[300px] lg:w-[340px]">
                    <div className="border-b p-3">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="font-semibold text-gray-800">
                                Campaigns
                            </h2>
                            <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
                                {selectedIds.length} selected
                            </span>
                        </div>

                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                value={campaignSearch}
                                onChange={(event) =>
                                    setCampaignSearch(event.target.value)
                                }
                                placeholder="Search campaigns..."
                                className="h-10 w-full rounded-lg border bg-gray-50 pl-9 pr-3 text-sm outline-none focus:border-green-500 focus:bg-white"
                            />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <input
                                type="date"
                                value={dateFrom}
                                onChange={(event) =>
                                    setDateFrom(event.target.value)
                                }
                                className="min-w-0 rounded-lg border px-2 py-2 text-xs"
                                title="From date"
                            />
                            <input
                                type="date"
                                value={dateTo}
                                onChange={(event) =>
                                    setDateTo(event.target.value)
                                }
                                className="min-w-0 rounded-lg border px-2 py-2 text-xs"
                                title="To date"
                            />
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                            <span className="text-xs text-gray-500">
                                {filteredCampaigns.length} campaigns loaded
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedIds([]);
                                    setActiveCampaignId(null);
                                    setResults([]);
                                }}
                                className="text-xs font-medium text-red-600 hover:underline"
                            >
                                Clear selection
                            </button>
                        </div>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {filteredCampaigns.map((campaign) => {
                            const selected = selectedIds.includes(campaign.id);
                            const active = activeCampaignId === campaign.id;

                            return (
                                <button
                                    key={campaign.id}
                                    type="button"
                                    onClick={() => toggleCampaign(campaign)}
                                    className={`flex w-full gap-3 border-b px-3 py-3 text-left transition ${
                                        active
                                            ? "border-l-4 border-l-green-600 bg-green-50"
                                            : "border-l-4 border-l-transparent hover:bg-gray-50"
                                    }`}
                                >
                                    <span
                                        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                            selected
                                                ? "border-green-600 bg-green-600 text-white"
                                                : "border-gray-300 bg-white"
                                        }`}
                                    >
                                        {selected && (
                                            <Check className="h-3.5 w-3.5" />
                                        )}
                                    </span>

                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-start justify-between gap-2">
                                            <span className="line-clamp-2 text-sm font-semibold text-gray-800">
                                                {campaign.name}
                                            </span>
                                            <Status value={campaign.status} />
                                        </span>

                                        <span className="mt-2 flex items-center gap-1 text-xs text-gray-500">
                                            <CalendarDays className="h-3 w-3" />
                                            {dateFmt(campaign.created_at)}
                                        </span>

                                        <span className="mt-2 flex items-center justify-between text-xs">
                                            <span className="text-gray-500">
                                                Recipients
                                            </span>
                                            <span className="font-semibold text-gray-700">
                                                {fmt(campaign.total_recipients)}
                                            </span>
                                        </span>

                                        <span className="mt-1 flex items-center justify-between text-xs">
                                            <span className="text-gray-500">
                                                Delivered / Read
                                            </span>
                                            <span className="font-medium text-gray-700">
                                                {fmt(campaign.delivered_count)}{" "}
                                                / {fmt(campaign.read_count)}
                                            </span>
                                        </span>
                                    </span>
                                </button>
                            );
                        })}

                        {filteredCampaigns.length === 0 && (
                            <div className="p-8 text-center text-sm text-gray-500">
                                No campaigns found.
                            </div>
                        )}

                        {hasMore && (
                            <div className="p-3">
                                <button
                                    type="button"
                                    onClick={() => void loadCampaigns(false)}
                                    disabled={loadingCampaigns}
                                    className="w-full rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                                >
                                    {loadingCampaigns
                                        ? "Loading..."
                                        : "Load More Campaigns"}
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="shrink-0 border-t bg-gray-50 p-3">
                        <button
                            type="button"
                            onClick={() => void runAnalysis()}
                            disabled={
                                selectedIds.length === 0 || loadingRecords
                            }
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {loadingRecords ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <BarChart3 className="h-4 w-4" />
                            )}
                            {loadingRecords
                                ? "Loading Records..."
                                : "Show Campaign Records"}
                        </button>
                    </div>
                </aside>

                {/* RIGHT: Selected campaign records */}
                <main className="hidden min-w-0 flex-1 flex-col overflow-hidden bg-gray-50 sm:flex">
                    {!results.length && !loadingRecords ? (
                        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                            <div className="rounded-full bg-green-100 p-5 text-green-700">
                                <BarChart3 className="h-10 w-10" />
                            </div>
                            <h2 className="mt-4 text-lg font-semibold text-gray-800">
                                Campaign Records
                            </h2>
                            <p className="mt-2 max-w-md text-sm text-gray-500">
                                Left side se campaign select karein. Multiple
                                campaigns bhi select kar sakte hain. Phir
                                Show Campaign Records par click karein.
                            </p>
                            {selectedCampaigns.length > 0 && (
                                <p className="mt-3 text-sm font-semibold text-green-700">
                                    {selectedCampaigns.length} campaigns
                                    selected
                                </p>
                            )}
                        </div>
                    ) : loadingRecords ? (
                        <div className="flex flex-1 flex-col items-center justify-center">
                            <Loader2 className="h-9 w-9 animate-spin text-green-700" />
                            <p className="mt-3 text-sm text-gray-500">
                                Campaign records load ho rahe hain...
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Right panel header */}
                            <div className="shrink-0 border-b bg-white px-5 py-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <h2 className="text-lg font-bold text-gray-900">
                                            {results.length === 1
                                                ? results[0].campaign.name
                                                : "Combined Campaign Records"}
                                        </h2>
                                        <p className="mt-1 text-xs text-gray-500">
                                            {results.length} campaigns selected
                                            {activeCampaign
                                                ? ` · Active: ${activeCampaign.name}`
                                                : ""}
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={exportSummary}
                                        className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-gray-50"
                                    >
                                        <Download className="h-4 w-4" />
                                        Summary CSV
                                    </button>
                                </div>
                            </div>

                            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 lg:p-5">
                                {/* Summary metrics */}
                                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                                    <Metric
                                        label="Campaigns"
                                        value={fmt(results.length)}
                                    />
                                    <Metric
                                        label="Total Recipients"
                                        value={fmt(totalRecipients)}
                                    />
                                    <Metric
                                        label="Unique Answer Users"
                                        value={fmt(uniqueUsers)}
                                        color="text-green-700"
                                    />
                                    <Metric
                                        label="Total Button Clicks"
                                        value={fmt(totalClicks)}
                                        color="text-blue-700"
                                    />
                                </div>

                                {/* Campaign summary table */}
                                <section className="overflow-hidden rounded-xl border bg-white">
                                    <div className="flex items-center justify-between border-b px-4 py-3">
                                        <h3 className="font-semibold text-gray-800">
                                            Campaign-wise Summary
                                        </h3>
                                    </div>

                                    <div className="overflow-x-auto">
                                        <table className="w-full min-w-[750px] text-left text-sm">
                                            <thead className="bg-gray-50 text-xs text-gray-500">
                                                <tr>
                                                    <th className="px-4 py-3">
                                                        Campaign
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Recipients
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Delivered
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Read
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Failed
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Bot Clicks
                                                    </th>
                                                    <th className="px-4 py-3">
                                                        Unique
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {results.map((item) => (
                                                    <tr
                                                        key={item.campaign.id}
                                                        className="hover:bg-gray-50"
                                                    >
                                                        <td className="max-w-[220px] px-4 py-3 font-medium text-gray-800">
                                                            {item.campaign.name}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            {fmt(
                                                                item.campaign
                                                                    .total_recipients
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-green-700">
                                                            {fmt(
                                                                item.campaign
                                                                    .delivered_count
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-purple-700">
                                                            {fmt(
                                                                item.campaign
                                                                    .read_count
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-red-700">
                                                            {fmt(
                                                                item.campaign
                                                                    .failed_count
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            {fmt(
                                                                item.totalClicks
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            {fmt(
                                                                item.uniqueUsers
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>

                                {/* Question-wise records */}
                                <section className="overflow-hidden rounded-xl border bg-white">
                                    <div className="border-b p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <h3 className="font-semibold text-gray-900">
                                                    Question-wise Bot Records
                                                </h3>
                                                <p className="mt-1 text-xs text-gray-500">
                                                    Answer button par click
                                                    karne wale users
                                                </p>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={exportAnswers}
                                                className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-gray-50"
                                            >
                                                <Download className="h-4 w-4" />
                                                Export Answers
                                            </button>
                                        </div>

                                        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
                                            <div>
                                                <label className="mb-1 block text-xs font-medium text-gray-600">
                                                    Select Question
                                                </label>
                                                <div className="relative">
                                                    <select
                                                        value={selectedQuestion}
                                                        onChange={(event) =>
                                                            setSelectedQuestion(
                                                                event.target
                                                                    .value
                                                            )
                                                        }
                                                        className="h-10 w-full appearance-none rounded-lg border bg-white px-3 pr-9 text-sm"
                                                    >
                                                        <option value="all">
                                                            All Questions
                                                        </option>
                                                        {questions.map(
                                                            (question) => (
                                                                <option
                                                                    key={
                                                                        question
                                                                    }
                                                                    value={
                                                                        question
                                                                    }
                                                                >
                                                                    {question}
                                                                </option>
                                                            )
                                                        )}
                                                    </select>
                                                    <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-gray-400" />
                                                </div>
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-xs font-medium text-gray-600">
                                                    Search Question / Answer
                                                </label>
                                                <input
                                                    value={answerSearch}
                                                    onChange={(event) =>
                                                        setAnswerSearch(
                                                            event.target.value
                                                        )
                                                    }
                                                    placeholder="Search answer..."
                                                    className="h-10 w-full rounded-lg border px-3 text-sm"
                                                />
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-xs font-medium text-gray-600">
                                                    Search Mobile
                                                </label>
                                                <input
                                                    value={phoneSearch}
                                                    onChange={(event) =>
                                                        setPhoneSearch(
                                                            event.target.value
                                                        )
                                                    }
                                                    placeholder="Mobile number..."
                                                    className="h-10 w-full rounded-lg border px-3 text-sm"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between border-b bg-gray-50 px-4 py-3">
                                        <span className="text-xs text-gray-600">
                                            {visibleGroups.length} answer
                                            groups
                                        </span>
                                        <span className="text-xs font-semibold text-green-700">
                                            {fmt(uniqueUsers)} unique users
                                        </span>
                                    </div>

                                    <div className="space-y-3 p-3">
                                        {paginatedGroups.map((group) => {
                                            const expanded =
                                                expandedAnswers.includes(
                                                    group.key
                                                );

                                            return (
                                                <div
                                                    key={group.key}
                                                    className="overflow-hidden rounded-lg border"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleAnswer(
                                                                group.key
                                                            )
                                                        }
                                                        className="flex w-full items-center justify-between gap-3 bg-white p-4 text-left hover:bg-gray-50"
                                                    >
                                                        <span className="min-w-0">
                                                            <span className="block text-xs font-medium text-gray-500">
                                                                {
                                                                    group.question
                                                                }
                                                            </span>
                                                            <span className="mt-1 block font-semibold text-gray-900">
                                                                {
                                                                    group.answer
                                                                }
                                                            </span>
                                                            <span className="mt-1 block text-xs text-gray-500">
                                                                {
                                                                    group.campaigns
                                                                        .length
                                                                }{" "}
                                                                campaigns
                                                            </span>
                                                        </span>

                                                        <span className="flex shrink-0 items-center gap-3">
                                                            <span className="rounded-lg bg-green-50 px-3 py-2 text-xs font-bold text-green-800">
                                                                {fmt(
                                                                    group.phones
                                                                        .length
                                                                )}{" "}
                                                                Users
                                                            </span>
                                                            <ChevronDown
                                                                className={`h-4 w-4 text-gray-500 transition ${
                                                                    expanded
                                                                        ? "rotate-180"
                                                                        : ""
                                                                }`}
                                                            />
                                                        </span>
                                                    </button>

                                                    {expanded && (
                                                        <div className="border-t bg-gray-50">
                                                            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                                                                <span className="text-xs font-semibold text-gray-600">
                                                                    {
                                                                        group.phones
                                                                            .length
                                                                    }{" "}
                                                                    unique
                                                                    mobile
                                                                    numbers
                                                                </span>

                                                                <div className="flex flex-wrap gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            void copyNumbers(
                                                                                group.phones
                                                                            )
                                                                        }
                                                                        className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100"
                                                                    >
                                                                        <Copy className="h-3.5 w-3.5" />
                                                                        Copy
                                                                    </button>

                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            sendToInbox(
                                                                                group.phones
                                                                            )
                                                                        }
                                                                        className="flex items-center gap-1.5 rounded-lg bg-[#008069] px-3 py-2 text-xs font-semibold text-white hover:bg-[#006e5b]"
                                                                    >
                                                                        <MessageCircle className="h-3.5 w-3.5" />
                                                                        WhatsApp
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            <div className="overflow-x-auto">
                                                                <table className="w-full min-w-[550px] text-left text-sm">
                                                                    <thead className="bg-white text-xs text-gray-500">
                                                                        <tr>
                                                                            <th className="px-4 py-3">
                                                                                #
                                                                            </th>
                                                                            <th className="px-4 py-3">
                                                                                Mobile
                                                                                Number
                                                                            </th>
                                                                            <th className="px-4 py-3">
                                                                                Click
                                                                                Date
                                                                            </th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y bg-white">
                                                                        {group.visiblePhones?.map(
                                                                            (
                                                                                phone,
                                                                                index
                                                                            ) => {
                                                                                const user =
                                                                                    group.users.find(
                                                                                        (
                                                                                            item
                                                                                        ) =>
                                                                                            item.phone_number?.trim() ===
                                                                                            phone
                                                                                    );

                                                                                return (
                                                                                    <tr
                                                                                        key={
                                                                                            phone
                                                                                        }
                                                                                        className="hover:bg-gray-50"
                                                                                    >
                                                                                        <td className="px-4 py-3 text-gray-500">
                                                                                            {index +
                                                                                                1}
                                                                                        </td>
                                                                                        <td className="px-4 py-3 font-medium text-gray-800">
                                                                                            {phone}
                                                                                        </td>
                                                                                        <td className="px-4 py-3 text-gray-500">
                                                                                            {dateFmt(
                                                                                                user?.received_at
                                                                                            )}
                                                                                        </td>
                                                                                    </tr>
                                                                                );
                                                                            }
                                                                        )}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}

                                        {paginatedGroups.length === 0 && (
                                            <div className="rounded-lg border border-dashed p-10 text-center text-sm text-gray-500">
                                                Is question ya search ke liye
                                                koi answer record nahi mila.
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3">
                                        <span className="text-xs text-gray-500">
                                            {visibleGroups.length} answer
                                            groups · Page {page} of {totalPages}
                                        </span>

                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPage((value) =>
                                                        Math.max(1, value - 1)
                                                    )
                                                }
                                                disabled={page <= 1}
                                                className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                                            >
                                                Previous
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPage((value) =>
                                                        Math.min(
                                                            totalPages,
                                                            value + 1
                                                        )
                                                    )
                                                }
                                                disabled={page >= totalPages}
                                                className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                                            >
                                                Next
                                            </button>
                                        </div>
                                    </div>
                                </section>
                            </div>
                        </>
                    )}
                </main>
            </div>
        </div>
    );
}

export default function WhatsAppCampaignRecordsPage() {
    return (
        <PermissionGuard page="WhatsApp Campaign Analysis">
            <CampaignRecordsContent />
        </PermissionGuard>
    );
}
