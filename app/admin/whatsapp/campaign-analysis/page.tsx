
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    BarChart3,
    CheckSquare,

    RefreshCw,
    Search,
    Square,
    Trash2,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import PermissionGuard from "@/app/components/admin/PermissionGuard";
import { BotAnalysis } from "./BotAnalysis";



type Campaign = {
    id: string;
    template_id: string | null;
    template_name?: string;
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
type WhatsAppTemplate = {
    id: string;
    template_name: string;
    language_code: string;
    category: string;
    status: string;
    components: unknown;
    created_at: string;
};

type TemplateComponent = {
    type?: string;
    format?: string;
    text?: string;
    buttons?: {
        type?: string;
        text?: string;
        url?: string;
    }[];
    example?: {
        header_handle?: string | string[];
    };
};

function getTemplateComponents(template: WhatsAppTemplate) {
    return Array.isArray(template.components)
        ? (template.components as TemplateComponent[])
        : [];
}
type CampaignRecipientRow = {
    campaign_id: string;
    status: string | null;
    message_id: string | null;
};

type CampaignLogRow = {
    message_id: string | null;
    status: string | null;
};

function normalizeCampaignStatus(value: string | null | undefined) {
    const status = (value ?? "").toLowerCase().trim();

    if (status === "read") return "read";
    if (status === "delivered") return "delivered";
    if (status === "failed") return "failed";
    if (status === "sent") return "sent";
    if (status === "accepted") return "accepted";

    if (["queued", "sending", "skipped"].includes(status)) {
        return "pending";
    }

    return "unknown";
}

function getCampaignRecipientStatus(
    recipient: CampaignRecipientRow,
    logs: CampaignLogRow[]
) {
    const statuses = logs
        .filter((log) => log.status && log.status.toLowerCase() !== "status")
        .map((log) => normalizeCampaignStatus(log.status));

    if (statuses.includes("read")) return "read";
    if (statuses.includes("delivered")) return "delivered";
    if (statuses.includes("failed")) return "failed";
    if (statuses.includes("sent")) return "sent";
    if (statuses.includes("accepted")) return "accepted";

    return normalizeCampaignStatus(recipient.status);
}
function formatDate(value: string | null | undefined) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function StatusBadge({ status }: { status: string }) {
    const styles: Record<string, string> = {
        completed: "bg-green-100 text-green-800",
        running: "bg-blue-100 text-blue-800",
        queued: "bg-amber-100 text-amber-800",
        paused: "bg-amber-100 text-amber-800",
        cancelled: "bg-gray-100 text-gray-700",
        draft: "bg-gray-100 text-gray-700",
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

function CampaignHistoryContent() {
    const [activeView, setActiveView] = useState<"campaigns" | "bots">(
        "campaigns"
    );

    const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
    const [selectedTemplate, setSelectedTemplate] =
        useState<WhatsAppTemplate | null>(null);
    const [templatesLoading, setTemplatesLoading] = useState(true);
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [campaignOffset, setCampaignOffset] = useState(0);
    const [totalCampaigns, setTotalCampaigns] = useState(0);
    const CAMPAIGN_PAGE_SIZE = 10;
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [search, setSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [templateDateFrom, setTemplateDateFrom] = useState("");
    const [templateDateTo, setTemplateDateTo] = useState("");
    const [templateSort, setTemplateSort] = useState<"newest" | "oldest">("newest");

    const loadTemplates = useCallback(async () => {
        setTemplatesLoading(true);
        setError("");

        try {
            const { data, error: queryError } = await supabase
                .from("whatsapp_templates")
                .select(
                    "id, template_name, language_code, category, status, components, created_at"
                )
                .eq("status", "Active")
                .order("template_name", { ascending: true });

            if (queryError) throw queryError;

            setTemplates((data ?? []) as WhatsAppTemplate[]);
        } catch (err) {
            console.error("Template Load Error:", err);

            setError(
                err instanceof Error
                    ? err.message
                    : "Templates load nahi ho sake."
            );
        } finally {
            setTemplatesLoading(false);
        }
    }, []);

    const loadCampaigns = useCallback(async () => {
        if (!selectedTemplate) return;

        setLoading(true);
        setError("");
        setNotice("");
        setCampaigns([]);
        setSelectedIds([]);
        setCampaignOffset(0);
        setHasMore(false);

        try {
            const { data, error: queryError, count } = await supabase
                .from("whatsapp_campaigns")
                .select(
                    "id, template_id, name, status, total_recipients, accepted_count, delivered_count, read_count, failed_count, estimated_cost, created_at, started_at, completed_at",
                    { count: "exact" }
                )
                .eq("template_id", selectedTemplate.id)
                .order("created_at", { ascending: false })
                .range(0, CAMPAIGN_PAGE_SIZE - 1);

            if (queryError) throw queryError;

            const rows = (data ?? []).map((row) => ({
                ...row,
                template_name: selectedTemplate.template_name,
            })) as Campaign[];

            setCampaigns(rows);
            setTotalCampaigns(count ?? 0);
            setCampaignOffset(rows.length);
            setHasMore(rows.length < (count ?? 0));
        } catch (err) {
            console.error("Campaign Analysis Load Error:", err);

            const supabaseError = err as {
                message?: string;
                code?: string;
                details?: string;
                hint?: string;
            };

            setError(
                [
                    supabaseError.message || "Campaign history load nahi ho saki.",
                    supabaseError.code ? `Code: ${supabaseError.code}` : "",
                    supabaseError.details || "",
                    supabaseError.hint || "",
                ]
                    .filter(Boolean)
                    .join(" | ")
            );
        } finally {
            setLoading(false);
        }
    }, [selectedTemplate]);

    useEffect(() => {
        void loadTemplates();
    }, [loadTemplates]);

    useEffect(() => {
        if (selectedTemplate) {
            void loadCampaigns();
        }
    }, [selectedTemplate, loadCampaigns]);

    const loadMoreCampaigns = useCallback(async () => {
        if (loadingMore || !hasMore || !selectedTemplate) return;

        setLoadingMore(true);
        setError("");

        try {
            const { data, error: queryError } = await supabase
                .from("whatsapp_campaigns")
                .select(
                    "id, template_id, name, status, total_recipients, accepted_count, delivered_count, read_count, failed_count, estimated_cost, created_at, started_at, completed_at"
                )
                .eq("template_id", selectedTemplate.id)
                .order("created_at", { ascending: false })
                .range(
                    campaignOffset,
                    campaignOffset + CAMPAIGN_PAGE_SIZE - 1
                );

            if (queryError) throw queryError;

            const rows = (data ?? []).map((row) => ({
                ...row,
                template_name: selectedTemplate.template_name,
            })) as Campaign[];

            setCampaigns((current) => [
                ...current,
                ...rows.filter(
                    (row) => !current.some((item) => item.id === row.id)
                ),
            ]);

            const newOffset = campaignOffset + rows.length;

            setCampaignOffset(newOffset);
            setHasMore(newOffset < totalCampaigns);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "More campaigns load nahi ho saki."
            );
        } finally {
            setLoadingMore(false);
        }
    }, [
        campaignOffset,
        hasMore,
        loadingMore,
        selectedTemplate,
        totalCampaigns,
    ]);

    const filteredCampaigns = useMemo(() => {
        const term = search.trim().toLowerCase();

        return campaigns.filter((campaign) => {
            const matchesSearch =
                !term ||
                (campaign.name ?? "").toLowerCase().includes(term) ||
                (campaign.status ?? "").toLowerCase().includes(term);

            const timestamp = new Date(campaign.created_at).getTime();

            const createdDate = Number.isNaN(timestamp)
                ? ""
                : new Date(timestamp).toISOString().slice(0, 10);

            return (
                matchesSearch &&
                (!dateFrom || createdDate >= dateFrom) &&
                (!dateTo || createdDate <= dateTo)
            );
        });
    }, [campaigns, search, dateFrom, dateTo]);
    const filteredTemplates = useMemo(() => {
        const getLocalDateKey = (value: string) => {
            const date = new Date(value);

            if (Number.isNaN(date.getTime())) return "";

            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const day = String(date.getDate()).padStart(2, "0");

            return `${year}-${month}-${day}`;
        };

        return [...templates]
            .filter((template) => {
                const createdDate = getLocalDateKey(template.created_at);

                return (
                    (!templateDateFrom || createdDate >= templateDateFrom) &&
                    (!templateDateTo || createdDate <= templateDateTo)
                );
            })
            .sort((a, b) => {
                const dateA = new Date(a.created_at).getTime();
                const dateB = new Date(b.created_at).getTime();

                return templateSort === "newest"
                    ? dateB - dateA
                    : dateA - dateB;
            });
    }, [templates, templateDateFrom, templateDateTo, templateSort]);
    const allVisibleSelected =
        filteredCampaigns.length > 0 &&
        filteredCampaigns.every((campaign) =>
            selectedIds.includes(campaign.id)
        );

    function toggleCampaign(id: string) {
        setSelectedIds((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    }

    function toggleVisibleCampaigns() {
        if (allVisibleSelected) {
            const visibleIds = new Set(
                filteredCampaigns.map((campaign) => campaign.id)
            );

            setSelectedIds((current) =>
                current.filter((id) => !visibleIds.has(id))
            );
        } else {
            setSelectedIds((current) =>
                Array.from(
                    new Set([
                        ...current,
                        ...filteredCampaigns.map((campaign) => campaign.id),
                    ])
                )
            );
        }
    }

    async function deleteSelectedCampaigns() {
        if (!selectedIds.length || deleting) return;

        const confirmed = window.confirm(
            `${selectedIds.length} selected campaign(s) aur unke recipient records delete karne hain? Yeh action undo nahi ho sakta.`
        );

        if (!confirmed) return;

        setDeleting(true);
        setError("");
        setNotice("");

        try {
            const idsToDelete = [...selectedIds];

            const { data: recipientData, error: recipientFetchError } =
                await supabase
                    .from("whatsapp_campaign_recipients")
                    .select("id,message_id")
                    .in("campaign_id", idsToDelete);

            if (recipientFetchError) throw recipientFetchError;

            const messageIds = Array.from(
                new Set(
                    (recipientData ?? [])
                        .map((row) => row.message_id as string | null)
                        .filter((id): id is string => Boolean(id))
                )
            );

            for (let i = 0; i < messageIds.length; i += 100) {
                const batch = messageIds.slice(i, i + 100);

                const { error: logDeleteError } = await supabase
                    .from("whatsapp_message_logs")
                    .delete()
                    .eq("direction", "outbound")
                    .in("message_id", batch);

                if (logDeleteError) throw logDeleteError;
            }

            const { error: recipientDeleteError } = await supabase
                .from("whatsapp_campaign_recipients")
                .delete()
                .in("campaign_id", idsToDelete);

            if (recipientDeleteError) throw recipientDeleteError;

            const { data: deletedCampaigns, error: campaignDeleteError } =
                await supabase
                    .from("whatsapp_campaigns")
                    .delete()
                    .in("id", idsToDelete)
                    .select("id");

            if (campaignDeleteError) throw campaignDeleteError;

            if ((deletedCampaigns ?? []).length !== idsToDelete.length) {
                throw new Error(
                    `Only ${(deletedCampaigns ?? []).length} of ${idsToDelete.length} campaigns deleted. Check Supabase DELETE permissions (RLS).`
                );
            }

            setSelectedIds([]);

            setNotice(`${idsToDelete.length} campaign(s) delete ho gayi.`);

            await loadCampaigns();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Campaign delete nahi ho saki. Database permissions check karein."
            );
        } finally {
            setDeleting(false);
        }
    }

    return (
        <div className="space-y-6 p-4 md:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="flex items-center gap-2">
                        <BarChart3 className="h-7 w-7 text-green-700" />

                        <h1 className="text-2xl font-bold text-gray-900">
                            WhatsApp Campaign Analysis
                        </h1>
                    </div>


                </div>

                <button
                    type="button"
                    onClick={() => {
                        if (selectedTemplate) {
                            void loadCampaigns();
                        } else {
                            void loadTemplates();
                        }
                    }}
                    disabled={loading || deleting}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                >
                    <RefreshCw
                        className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                    />
                    Refresh
                </button>
            </div>
            <div className="flex flex-wrap gap-2 rounded-xl border bg-white p-2">
                <button
                    type="button"
                    onClick={() => setActiveView("campaigns")}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeView === "campaigns"
                        ? "bg-green-700 text-white"
                        : "text-gray-600 hover:bg-gray-100"
                        }`}
                >
                    Campaign Analysis
                </button>

                <button
                    type="button"
                    onClick={() => setActiveView("bots")}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeView === "bots"
                        ? "bg-green-700 text-white"
                        : "text-gray-600 hover:bg-gray-100"
                        }`}
                >
                    Bot Analysis
                </button>
            </div>
            {activeView === "campaigns" && (
                <>
                    {error && (
                        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                            <AlertCircle className="h-5 w-5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {notice && (
                        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                            {notice}
                        </div>
                    )}
                    {!selectedTemplate ? (
                        <section className="space-y-4">
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-lg font-bold text-gray-900">
                                            Approved WhatsApp Templates
                                        </h2>
                                        <p className="text-sm text-gray-500">
                                            Template select karke uski campaigns dekhein.
                                        </p>
                                    </div>

                                    <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-semibold text-green-800">
                                        {filteredTemplates.length} / {templates.length} Templates
                                    </span>
                                </div>

                                {/* Template Date Filters */}
                                <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
                                    <label className="text-xs text-gray-600">
                                        From Date
                                        <input
                                            type="date"
                                            value={templateDateFrom}
                                            onChange={(event) => setTemplateDateFrom(event.target.value)}
                                            className="mt-1 block h-9 rounded-lg border px-2 text-sm"
                                        />
                                    </label>

                                    <label className="text-xs text-gray-600">
                                        To Date
                                        <input
                                            type="date"
                                            value={templateDateTo}
                                            onChange={(event) => setTemplateDateTo(event.target.value)}
                                            className="mt-1 block h-9 rounded-lg border px-2 text-sm"
                                        />
                                    </label>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const now = new Date();
                                            const year = now.getFullYear();
                                            const month = String(now.getMonth() + 1).padStart(2, "0");
                                            const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();

                                            setTemplateDateFrom(`${year}-${month}-01`);
                                            setTemplateDateTo(
                                                `${year}-${month}-${String(lastDay).padStart(2, "0")}`
                                            );
                                        }}
                                        className="h-9 rounded-lg border border-green-700 px-3 text-xs font-semibold text-green-700 hover:bg-green-50"
                                    >
                                        This Month
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTemplateDateFrom("");
                                            setTemplateDateTo("");
                                        }}
                                        className="h-9 rounded-lg border px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                                    >
                                        All Dates
                                    </button>

                                    <label className="ml-auto text-xs text-gray-600">
                                        Sort By
                                        <select
                                            value={templateSort}
                                            onChange={(event) =>
                                                setTemplateSort(event.target.value as "newest" | "oldest")
                                            }
                                            className="mt-1 block h-9 rounded-lg border px-3 text-sm"
                                        >
                                            <option value="newest">Latest First</option>
                                            <option value="oldest">Oldest First</option>
                                        </select>
                                    </label>
                                </div>
                            </div>

                            {templatesLoading ? (
                                <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
                                    Templates load ho rahe hain...
                                </div>
                            ) : templates.length === 0 ? (
                                <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
                                    Koi Active template nahi mila.
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                                    {filteredTemplates.length === 0 ? (
                                        <div className="col-span-full rounded-xl border bg-white p-8 text-center text-sm text-gray-500">
                                            Is date range mein koi template nahi mila.
                                        </div>
                                    ) : filteredTemplates.map((template) => {
                                        const components = getTemplateComponents(template);

                                        const header = components.find(
                                            (item) => item.type === "HEADER"
                                        );

                                        const body = components.find(
                                            (item) => item.type === "BODY"
                                        );

                                        const footer = components.find(
                                            (item) => item.type === "FOOTER"
                                        );

                                        const buttonsComponent = components.find(
                                            (item) => item.type === "BUTTONS"
                                        );

                                        const headerHandle = Array.isArray(
                                            header?.example?.header_handle
                                        )
                                            ? header.example.header_handle[0]
                                            : header?.example?.header_handle;

                                        const imageUrl =
                                            header?.format === "IMAGE" &&
                                                typeof headerHandle === "string" &&
                                                /^https?:\/\//i.test(headerHandle)
                                                ? headerHandle
                                                : null;

                                        return (
                                            <button
                                                key={template.id}
                                                type="button"
                                                onClick={() => setSelectedTemplate(template)}
                                                className="group flex min-h-32 flex-col rounded-xl border border-gray-200 bg-white p-3 text-left transition hover:border-[#008069] hover:bg-gray-50 hover:shadow-sm"
                                            >
                                                <div className="flex w-full items-start justify-between gap-1">
                                                    <div className="min-w-0">
                                                        <span className="block break-words text-sm font-semibold text-gray-800 group-hover:text-[#008069]">
                                                            {template.template_name}
                                                        </span>

                                                        <span className="mt-1 block text-[10px] text-gray-500">
                                                            Created: {new Date(template.created_at).toLocaleDateString("en-IN", {
                                                                day: "2-digit",
                                                                month: "short",
                                                                year: "numeric",
                                                            })}
                                                        </span>
                                                    </div>

                                                    <span className="shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[9px] font-semibold text-green-800">
                                                        Active
                                                    </span>
                                                </div>

                                                <p className="mt-1 text-[10px] text-gray-500">
                                                    {template.language_code} · {template.category}
                                                </p>

                                                {header?.format === "IMAGE" && (
                                                    <div className="mt-2">
                                                        {imageUrl ? (
                                                            <img
                                                                src={imageUrl}
                                                                alt="Template header"
                                                                className="h-16 w-full rounded-lg border object-contain"
                                                            />
                                                        ) : (
                                                            <span className="inline-block rounded-md bg-gray-100 px-2 py-1 text-[10px] text-gray-500">
                                                                IMAGE HEADER
                                                            </span>
                                                        )}
                                                    </div>
                                                )}

                                                {header?.format && header.format !== "IMAGE" && (
                                                    <p className="mt-2 line-clamp-1 text-xs text-gray-500">
                                                        Header: {header.text || header.format}
                                                    </p>
                                                )}

                                                <p className="mt-2 line-clamp-5 whitespace-pre-wrap break-words text-xs leading-5 text-gray-600">
                                                    {body?.text || "Message body available nahi hai."}
                                                </p>

                                                {footer?.text && (
                                                    <p className="mt-2 line-clamp-1 text-[10px] text-gray-400">
                                                        Footer: {footer.text}
                                                    </p>
                                                )}

                                                {buttonsComponent?.buttons &&
                                                    buttonsComponent.buttons.length > 0 && (
                                                        <div className="mt-3 flex flex-wrap gap-1.5">
                                                            {buttonsComponent.buttons.map(
                                                                (button, index) => (
                                                                    <span
                                                                        key={`${template.id}-button-${index}`}
                                                                        className="rounded-full border border-[#008069]/30 bg-white px-2 py-1 text-[10px] font-medium text-[#008069]"
                                                                        title={`${button.type || "UNKNOWN"}${button.url ? ` · ${button.url}` : ""}`}
                                                                    >
                                                                        {button.text || "Button"}
                                                                    </span>
                                                                )
                                                            )}
                                                        </div>
                                                    )}

                                                <span className="mt-auto pt-3 text-[10px] font-semibold text-[#008069]">
                                                    View Campaigns →
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold uppercase text-gray-500">
                                        Selected Template
                                    </p>
                                    <h2 className="break-words text-lg font-bold text-gray-900">
                                        {selectedTemplate.template_name}
                                    </h2>
                                    <p className="text-xs text-gray-500">
                                        {selectedTemplate.language_code} · {selectedTemplate.category}
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedTemplate(null);
                                        setCampaigns([]);
                                        setSelectedIds([]);
                                        setError("");
                                        setNotice("");
                                        setSearch("");
                                        setDateFrom("");
                                        setDateTo("");
                                    }}
                                    className="shrink-0 rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-gray-50"
                                >
                                    ← Back to Templates
                                </button>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div className="rounded-xl border bg-white p-4">
                                    <p className="text-sm text-gray-500">Campaigns loaded</p>
                                    <p className="mt-2 text-2xl font-bold">
                                        {campaigns.length.toLocaleString("en-IN")} / {totalCampaigns.toLocaleString("en-IN")}
                                    </p>
                                    <p className="mt-1 text-xs text-gray-500">
                                        Loaded campaigns / Total campaigns
                                    </p>
                                </div>

                                <div className="rounded-xl border bg-white p-4">
                                    <p className="text-sm text-gray-500">Selected campaigns</p>
                                    <p className="mt-2 text-2xl font-bold">
                                        {selectedIds.length.toLocaleString("en-IN")}
                                    </p>
                                    <p className="mt-1 text-xs text-gray-500">
                                        For bulk deletion
                                    </p>
                                </div>

                                <div className="rounded-xl border bg-white p-4">
                                    <p className="text-sm text-gray-500">Visible campaigns</p>
                                    <p className="mt-2 text-2xl font-bold">
                                        {filteredCampaigns.length.toLocaleString("en-IN")}
                                    </p>
                                    <p className="mt-1 text-xs text-gray-500">
                                        After filters
                                    </p>
                                </div>
                            </div>

                            <section className="overflow-hidden rounded-xl border bg-white">
                                <div className="space-y-4 border-b p-4">
                                    <h2 className="text-lg font-semibold text-gray-900">
                                        Campaign History
                                    </h2>

                                    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                                        {/* Campaign Search */}
                                        <div className="relative min-w-0 flex-1">
                                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                                            <input
                                                value={search}
                                                onChange={(event) => setSearch(event.target.value)}
                                                placeholder="Campaign name search karein..."
                                                className="h-10 w-full rounded-lg border py-2 pl-9 pr-3 text-sm"
                                            />
                                        </div>

                                        {/* From Date */}
                                        <label className="w-full text-sm text-gray-600 lg:w-44">
                                            From
                                            <input
                                                type="date"
                                                value={dateFrom}
                                                onChange={(event) => setDateFrom(event.target.value)}
                                                className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"
                                            />
                                        </label>

                                        {/* To Date */}
                                        <label className="w-full text-sm text-gray-600 lg:w-44">
                                            To
                                            <input
                                                type="date"
                                                value={dateTo}
                                                onChange={(event) => setDateTo(event.target.value)}
                                                className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"
                                            />
                                        </label>

                                        {/* Analyze Selected */}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (selectedIds.length === 0) return;

                                                window.location.href = `/admin/whatsapp/campaign-analysis/${encodeURIComponent(
                                                    selectedIds.join(",")
                                                )}`;
                                            }}
                                            disabled={!selectedIds.length || loading || deleting}
                                            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <BarChart3 className="h-4 w-4" />
                                            Analyze Selected ({selectedIds.length})
                                        </button>

                                        {/* Delete Button */}
                                        <button
                                            type="button"
                                            onClick={() => void deleteSelectedCampaigns()}
                                            disabled={!selectedIds.length || deleting || loading}
                                            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                            {deleting
                                                ? "Deleting..."
                                                : `Delete Selected (${selectedIds.length})`}
                                        </button>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[1150px] text-left text-sm">
                                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                            <tr>
                                                <th className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={toggleVisibleCampaigns}
                                                        title="Select or deselect visible campaigns"
                                                        aria-label="Select or deselect visible campaigns"
                                                    >
                                                        {allVisibleSelected ? (
                                                            <CheckSquare className="h-5 w-5" />
                                                        ) : (
                                                            <Square className="h-5 w-5" />
                                                        )}
                                                    </button>
                                                </th>

                                                <th className="px-4 py-3">Created</th>
                                                <th className="px-4 py-3">Approved Message Name</th>
                                                <th className="px-4 py-3">Campaign Name</th>
                                                <th className="px-4 py-3">Recipients</th>
                                                <th className="px-4 py-3">Failed</th>
                                                <th className="px-4 py-3">Accepted</th>
                                                <th className="px-4 py-3">Delivered</th>
                                                <th className="px-4 py-3">Read</th>
                                                <th className="px-4 py-3 text-right">Cost (₹)</th>

                                            </tr>
                                        </thead>

                                        <tbody className="divide-y">
                                            {loading ? (
                                                <tr>
                                                    <td
                                                        colSpan={10}
                                                        className="px-4 py-10 text-center text-gray-500"
                                                    >
                                                        Campaigns load ho rahi hain...
                                                    </td>
                                                </tr>
                                            ) : filteredCampaigns.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={10}
                                                        className="px-4 py-10 text-center text-gray-500"
                                                    >
                                                        Koi campaign nahi mili.
                                                    </td>
                                                </tr>
                                            ) : (
                                                filteredCampaigns.map((campaign) => (
                                                    <tr
                                                        key={campaign.id}
                                                        className={
                                                            selectedIds.includes(campaign.id)
                                                                ? "bg-red-50/50"
                                                                : "hover:bg-gray-50"
                                                        }
                                                    >
                                                        <td className="px-4 py-3">
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedIds.includes(campaign.id)}
                                                                onChange={() => toggleCampaign(campaign.id)}
                                                                aria-label={`Select ${campaign.name}`}
                                                                className="h-4 w-4 rounded"
                                                            />
                                                        </td>

                                                        <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                                                            {formatDate(campaign.created_at)}
                                                        </td>

                                                        <td className="px-4 py-3">
                                                            <span className="font-medium text-gray-700">
                                                                {campaign.template_name || "—"}
                                                            </span>
                                                        </td>

                                                        <td className="px-4 py-3">
                                                            <Link
                                                                href={`/admin/whatsapp/campaign-analysis/${encodeURIComponent(campaign.id)}`}
                                                                className="font-semibold text-green-700 hover:text-green-900 hover:underline"
                                                            >
                                                                {campaign.name}
                                                            </Link>
                                                        </td>

                                                        <td className="px-4 py-3">
                                                            {Number(campaign.total_recipients ?? 0).toLocaleString("en-IN")}
                                                        </td>

                                                        <td className="px-4 py-3 font-semibold text-red-600">
                                                            {Number(campaign.failed_count ?? 0).toLocaleString("en-IN")}
                                                        </td>

                                                        <td className="px-4 py-3">
                                                            {Number(campaign.accepted_count ?? 0).toLocaleString("en-IN")}
                                                        </td>

                                                        <td className="px-4 py-3">
                                                            {Number(campaign.delivered_count ?? 0).toLocaleString("en-IN")}
                                                        </td>

                                                        <td className="px-4 py-3 font-semibold text-green-600">
                                                            {Number(campaign.read_count ?? 0).toLocaleString("en-IN")}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-semibold text-gray-800">
                                                            ₹{Number(campaign.estimated_cost ?? 0).toFixed(2)}
                                                        </td>

                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="border-t px-4 py-3 text-xs text-gray-500">
                                    Showing {filteredCampaigns.length} of {campaigns.length} loaded
                                    campaigns.
                                </div>

                                {hasMore && (
                                    <div className="flex justify-center border-t p-4">
                                        <button
                                            type="button"
                                            onClick={() => void loadMoreCampaigns()}
                                            disabled={loadingMore || loading}
                                            className="inline-flex items-center gap-2 rounded-lg border border-green-700 px-6 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <RefreshCw
                                                className={`h-4 w-4 ${loadingMore ? "animate-spin" : ""}`}
                                            />
                                            {loadingMore ? "Loading..." : "Load More"}
                                        </button>
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </>
            )}

            {activeView === "bots" && <BotAnalysis />}
        </div>
    );
}

export default function WhatsAppCampaignAnalysisPage() {
    return (
        <PermissionGuard page="WhatsApp Campaign Analysis">
            <CampaignHistoryContent />
        </PermissionGuard>
    );
}
