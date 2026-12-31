"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Activity,
    ArrowDown,
    ArrowUp,
    Bot,
    Check,
    CirclePause,
    Copy,
    GitBranch,
    GripVertical,
    LoaderCircle,
    MessageSquare,
    Plus,
    Search,
    Settings2,
    Trash2,
    Workflow,
    Zap,
} from "lucide-react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

type BotStatus = "draft" | "active" | "paused";
type StartMode = "manual" | "automatic" | "both";

type BotOption = {
    id: string;
    title: string;
    nextNodeId: string;
};

type BotNode = {
    id: string;
    questionName?: string;
    question: string;
    type: "buttons" | "list" | "text" | "url_button" | "image" | "video" | "document";
    options: BotOption[];
    listButtonText?: string;
    urlButtonText?: string;
    urlButtonUrl?: string;

    // Common media fields
    mediaUrl?: string;
    mediaCaption?: string;
    mediaFileName?: string;
    mediaMimeType?: string;

    // Legacy video fields (existing bots compatibility)
    videoUrl?: string;
    videoCaption?: string;
    delayMinutes?: number;
    followUpEnabled?: boolean;
    followUpMinutes?: number;
    followUpMessage?: string;
    followUpType?: "buttons" | "list" | "text";
    followUpOptions?: BotOption[];
};
type GlobalFollowUpStep = {
    id: string;
    minutes: number;
    message: string;
    type: "buttons" | "list" | "text";
    options: BotOption[];
};

type BotFlow = {
    nodes: BotNode[];
    globalFollowUps?: GlobalFollowUpStep[];
    globalFollowUpDefaultMinutes?: number;
};

type BotTemplate = {
    id: string;
    name: string;
    description: string | null;
    status: BotStatus;
    start_mode: StartMode;
    trigger_keyword: string | null;
    flow: BotFlow;
    source_template_id?: string | null;
    created_at: string;
    updated_at: string;
};
type ApprovedWhatsAppTemplate = {
    id: string;
    template_name: string;
    language_code: string;
    status: string;
    components: any[];
};
const emptyFlow: BotFlow = {
    nodes: [
        {
            id: "question_1",
            question: "क्या आप हमारे कोर्स की जानकारी चाहते हैं?",
            type: "buttons",
            options: [
                { id: "yes", title: "Yes", nextNodeId: "" },
                { id: "no", title: "No", nextNodeId: "" },
                { id: "other", title: "Other", nextNodeId: "" },
            ],
        },
    ],
};

const card =
    "rounded-2xl border border-slate-200 bg-white shadow-sm";
const field =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";
const primary =
    "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50";
const secondary =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50";

function makeId() {
    return `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeFlow(value: unknown): BotFlow {
    if (
        value &&
        typeof value === "object" &&
        "nodes" in value &&
        Array.isArray((value as BotFlow).nodes)
    ) {
        const flowValue = value as BotFlow;

        return {
            nodes: flowValue.nodes.map((node, index) => ({
                ...node,
                questionName: node.questionName?.trim() || `Question ${index + 1}`,
                mediaUrl: node.mediaUrl ?? node.videoUrl ?? "",
                mediaCaption: node.mediaCaption ?? node.videoCaption ?? "",
                mediaFileName: node.mediaFileName ?? "",
                mediaMimeType: node.mediaMimeType ?? "",
                listButtonText: node.listButtonText ?? "Options",
                delayMinutes: node.delayMinutes ?? 0,
                followUpEnabled: node.followUpEnabled ?? false,
                followUpMinutes: node.followUpMinutes ?? 60,
                followUpMessage: node.followUpMessage ?? "",
                followUpType: node.followUpType ?? "buttons",
                followUpOptions: Array.isArray(node.followUpOptions)
                    ? node.followUpOptions
                    : [],
            })),

            globalFollowUps: Array.isArray(flowValue.globalFollowUps)
                ? flowValue.globalFollowUps.map((item) => ({
                    ...item,
                    id: item.id || makeId(),
                    minutes: item.minutes ?? 60,
                    message: item.message ?? "",
                    type: item.type ?? "text",
                    options: Array.isArray(item.options)
                        ? item.options
                        : [],
                }))
                : [],
            globalFollowUpDefaultMinutes:
                flowValue.globalFollowUpDefaultMinutes ?? 60,
        };
    }

    return {
        nodes: [],
        globalFollowUps: [],
        globalFollowUpDefaultMinutes: 60,
    };
}
function getQuestionStatus(
    node: BotNode,
    allNodes: BotNode[]
): "pending" | "connected" | "end" | "url" {
    if (
        node.type === "text" ||
        node.type === "image" ||
        node.type === "video" ||
        node.type === "document"
    ) {
        return "end";
    }

    if (node.type === "url_button") {
        return "url";
    }

    const allOptionsMapped =
        node.options.length > 0 &&
        node.options.every(
            (option) =>
                option.nextNodeId === "__END__" ||
                allNodes.some((target) => target.id === option.nextNodeId)
        );

    return allOptionsMapped ? "connected" : "pending";
}

function StatusBadge({ status }: { status: BotStatus }) {
    const styles: Record<BotStatus, string> = {
        draft: "bg-slate-100 text-slate-600",
        active: "bg-emerald-100 text-emerald-700",
        paused: "bg-amber-100 text-amber-700",
    };

    const labels: Record<BotStatus, string> = {
        draft: "Draft",
        active: "Active",
        paused: "Paused",
    };

    return (
        <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status]}`}
        >
            {labels[status]}
        </span>
    );
}

export default function WhatsAppBotsPage() {
    const [bots, setBots] = useState<BotTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadingNodeId, setUploadingNodeId] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [view, setView] = useState<"templates" | "builder">("templates");
    const [builderTab, setBuilderTab] = useState<"form" | "flow">("form");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [automationEnabled, setAutomationEnabled] = useState(true);
    const [defaultBotId, setDefaultBotId] = useState("");
    const [settingsLoading, setSettingsLoading] = useState(false);
    const [settingsSaving, setSettingsSaving] = useState(false);
    const loadBotSettings = useCallback(async () => {
        setSettingsLoading(true);
        setError("");

        const { data, error: settingsError } = await supabase
            .from("whatsapp_bot_automation_settings")
            .select("automation_enabled, default_bot_id")
            .eq("id", 1)
            .maybeSingle();

        if (settingsError) {
            setError(settingsError.message);
            setSettingsLoading(false);
            return;
        }

        if (data) {
            setAutomationEnabled(data.automation_enabled);
            setDefaultBotId(data.default_bot_id ?? "");
        }

        setSettingsLoading(false);
    }, []);

    useEffect(() => {
        void loadBotSettings();
    }, [loadBotSettings]);

    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [status, setStatus] = useState<BotStatus>("draft");
    const [approvedTemplates, setApprovedTemplates] = useState<ApprovedWhatsAppTemplate[]>([]);
    const [selectedTemplateId, setSelectedTemplateId] = useState("");
    const [startMode, setStartMode] = useState<StartMode>("manual");
    const [triggerKeyword, setTriggerKeyword] = useState("");
    const [flow, setFlow] = useState<BotFlow>(emptyFlow);
    const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
    const [focusQuestionNodeId, setFocusQuestionNodeId] = useState<string | null>(null);

    useEffect(() => {
        if (!focusQuestionNodeId || expandedNodeId !== focusQuestionNodeId) return;

        const questionInput = document.getElementById(
            `bot-question-input-${focusQuestionNodeId}`
        ) as HTMLTextAreaElement | null;

        if (!questionInput) return;

        questionInput.focus();
        questionInput.setSelectionRange(
            questionInput.value.length,
            questionInput.value.length
        );

        setFocusQuestionNodeId(null);
    }, [focusQuestionNodeId, expandedNodeId, flow.nodes]);
    const [followUpModalNodeId, setFollowUpModalNodeId] = useState<string | null>(null);
    const [globalFollowUpModalOpen, setGlobalFollowUpModalOpen] = useState(false);
    const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
    async function saveBotSettings() {
        setSettingsSaving(true);
        setError("");
        setNotice("");

        const { error: settingsError } = await supabase
            .from("whatsapp_bot_automation_settings")
            .upsert(
                {
                    id: 1,
                    automation_enabled: automationEnabled,
                    default_bot_id: defaultBotId || null,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: "id" },
            );

        if (settingsError) {
            setError(settingsError.message);
            setSettingsSaving(false);
            return;
        }

        setNotice("Bot Automation Settings सफलतापूर्वक Save हो गईं।");
        setSettingsSaving(false);
    }
    const loadBots = useCallback(async () => {
        setLoading(true);
        setError("");

        const { data, error: queryError } = await supabase
            .from("whatsapp_bot_templates")
            .select("*")
            .order("updated_at", { ascending: false });

        if (queryError) {
            setError(queryError.message);
            setBots([]);
        } else {
            setBots(
                (data ?? []).map((item) => ({
                    ...item,
                    flow: normalizeFlow(item.flow),
                })) as BotTemplate[]
            );
        }

        setLoading(false);
    }, []);
    const loadApprovedTemplates = useCallback(async () => {
        const { data, error } = await supabase
            .from("whatsapp_templates")
            .select("id, template_name, language_code, status, components")
            .eq("status", "Active")
            .order("template_name", { ascending: true });

        if (error) {
            setError(error.message);
            return;
        }

        setApprovedTemplates((data ?? []) as ApprovedWhatsAppTemplate[]);
    }, []);

    useEffect(() => {
        void loadApprovedTemplates();
    }, [loadApprovedTemplates]);

    useEffect(() => {
        void loadBots();
    }, [loadBots]);

    const filteredBots = useMemo(() => {
        const term = search.trim().toLowerCase();

        if (!term) return bots;

        return bots.filter(
            (bot) =>
                bot.name.toLowerCase().includes(term) ||
                (bot.description ?? "").toLowerCase().includes(term)
        );
    }, [bots, search]);

    function resetBuilder() {
        setEditingId(null);
        setName("");
        setDescription("");
        setStatus("draft");
        setStartMode("manual");
        setTriggerKeyword("");

        const firstNodeId = makeId();

        setFlow({
            nodes: [
                {
                    id: firstNodeId,
                    question: "",
                    type: "buttons",
                    options: [
                        { id: makeId(), title: "Yes", nextNodeId: "" },
                        { id: makeId(), title: "No", nextNodeId: "" },
                        { id: makeId(), title: "Other", nextNodeId: "" },
                    ],
                },
            ],
            globalFollowUps: [],
            globalFollowUpDefaultMinutes: 60,
        });

        setExpandedNodeId(firstNodeId);
        setBuilderTab("form");
        setError("");
        setNotice("");
        setView("builder");
    }

    function editBot(bot: BotTemplate) {
        setEditingId(bot.id);
        setSelectedTemplateId(bot.source_template_id ?? "");
        setName(bot.name);
        setDescription(bot.description ?? "");
        setStatus(bot.status);
        setStartMode(bot.start_mode);
        setTriggerKeyword(bot.trigger_keyword ?? "");

        const normalizedFlow = normalizeFlow(bot.flow);
        setFlow(normalizedFlow);
        setExpandedNodeId(null);

        setBuilderTab("form");
        setError("");
        setNotice("");
        setView("builder");
    }

    function updateNode(nodeId: string, patch: Partial<BotNode>) {
        setFlow((current) => ({
            ...current,
            nodes: current.nodes.map((node) =>
                node.id === nodeId ? { ...node, ...patch } : node
            ),
        }));
    }
    async function uploadBotMedia(nodeId: string, file: File) {
        setError("");
        setNotice("");

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "video/mp4",
            "application/pdf",
        ];

        if (!allowedTypes.includes(file.type.toLowerCase())) {
            setError("केवल JPG, PNG, MP4 और PDF files upload कर सकते हैं।");
            return;
        }

        if (file.size <= 0 || file.size > 50 * 1024 * 1024) {
            setError("File का size 50 MB से अधिक नहीं होना चाहिए।");
            return;
        }

        setUploadingNodeId(nodeId);

        try {
            const formData = new FormData();
            formData.append("file", file);

            const { data, error: uploadError } =
                await supabase.functions.invoke("whatsapp-media-upload", {
                    body: formData,
                });

            if (uploadError) {
                throw new Error(uploadError.message);
            }

            if (!data?.success || !data?.public_url) {
                throw new Error(data?.error || "Media upload नहीं हो पाया।");
            }

            updateNode(nodeId, {
                mediaUrl: data.public_url,
                mediaFileName: data.file_name,
                mediaMimeType: data.mime_type,
            });

            setNotice(`${file.name} सफलतापूर्वक upload हो गई।`);
        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : "Media upload में समस्या आई।"
            );
        } finally {
            setUploadingNodeId(null);
        }
    }
    function addNode() {
        const newNode: BotNode = {
            id: makeId(),
            question: "",
            type: "buttons",
            options: [
                { id: makeId(), title: "Option 1", nextNodeId: "" },
                { id: makeId(), title: "Option 2", nextNodeId: "" },
                { id: makeId(), title: "Option 3", nextNodeId: "" },
            ],
        };

        setFlow((current) => ({
            ...current,
            nodes: [...current.nodes, newNode],
        }));

        setExpandedNodeId(newNode.id);
    }
    function duplicateNode(nodeId: string) {
        let duplicatedNodeId = "";

        setFlow((current) => {
            const sourceIndex = current.nodes.findIndex(
                (node) => node.id === nodeId
            );

            if (sourceIndex === -1) return current;

            const sourceNode = current.nodes[sourceIndex];

            const duplicatedNode: BotNode = {
                ...sourceNode,
                id: makeId(),

                options: sourceNode.options.map((option) => ({
                    ...option,
                    id: makeId(),
                })),

                followUpOptions: (sourceNode.followUpOptions ?? []).map((option) => ({
                    ...option,
                    id: makeId(),
                })),
            };

            duplicatedNodeId = duplicatedNode.id;

            const updatedNodes = [...current.nodes];
            updatedNodes.splice(sourceIndex + 1, 0, duplicatedNode);

            return {
                ...current,
                nodes: updatedNodes,
            };
        });

        setExpandedNodeId(duplicatedNodeId);
        setFocusQuestionNodeId(duplicatedNodeId);
    }
    function addNodeForOption(nodeId: string, optionId: string) {
        const newNode: BotNode = {
            id: makeId(),
            question: "",
            type: "buttons",
            options: [
                { id: makeId(), title: "Option 1", nextNodeId: "" },
                { id: makeId(), title: "Option 2", nextNodeId: "" },
                { id: makeId(), title: "Option 3", nextNodeId: "" },
            ],
        };

        setFlow((current) => ({
            ...current,
            nodes: [
                ...current.nodes.map((node) =>
                    node.id === nodeId
                        ? {
                            ...node,
                            options: node.options.map((option) =>
                                option.id === optionId
                                    ? { ...option, nextNodeId: newNode.id }
                                    : option
                            ),
                        }
                        : node
                ),
                newNode,
            ],
        }));

        setExpandedNodeId(newNode.id);
        setFocusQuestionNodeId(newNode.id);
    }
    function deleteNode(nodeId: string) {
        setFlow((current) => ({
            ...current,
            nodes: current.nodes
                .filter((node) => node.id !== nodeId)
                .map((node) => ({
                    ...node,
                    options: node.options.map((option) =>
                        option.nextNodeId === nodeId
                            ? { ...option, nextNodeId: "" }
                            : option
                    ),
                })),
            globalFollowUps: (current.globalFollowUps ?? []).map((step) => ({
                ...step,
                options: step.options.map((option) =>
                    option.nextNodeId === nodeId
                        ? { ...option, nextNodeId: "" }
                        : option
                ),
            })),
        }));
    }

    function moveNode(draggedId: string, targetId: string) {
        if (draggedId === targetId) return;

        setFlow((current) => {
            const nodes = [...current.nodes];

            const fromIndex = nodes.findIndex(
                (node) => node.id === draggedId
            );

            const toIndex = nodes.findIndex(
                (node) => node.id === targetId
            );

            if (fromIndex === -1 || toIndex === -1) return current;

            const [movedNode] = nodes.splice(fromIndex, 1);
            nodes.splice(toIndex, 0, movedNode);

            return {
                ...current,
                nodes,
            };
        });

        setDraggedNodeId(null);
    }

    function addOption(nodeId: string) {
        setFlow((current) => ({
            ...current,
            nodes: current.nodes.map((node) =>
                node.id === nodeId
                    ? {
                        ...node,
                        options: [
                            ...node.options,
                            {
                                id: makeId(),
                                title: `Option ${node.options.length + 1}`,
                                nextNodeId: "",
                            },
                        ],
                    }
                    : node
            ),
        }));
    }

    function updateOption(
        nodeId: string,
        optionId: string,
        patch: Partial<BotOption>
    ) {
        setFlow((current) => ({
            ...current,
            nodes: current.nodes.map((node) =>
                node.id === nodeId
                    ? {
                        ...node,
                        options: node.options.map((option) =>
                            option.id === optionId
                                ? { ...option, ...patch }
                                : option
                        ),
                    }
                    : node
            ),
        }));
    }

    function deleteOption(nodeId: string, optionId: string) {
        setFlow((current) => ({
            ...current,
            nodes: current.nodes.map((node) =>
                node.id === nodeId
                    ? {
                        ...node,
                        options: node.options.filter(
                            (option) => option.id !== optionId
                        ),
                    }
                    : node
            ),
        }));
    }

    async function saveBot() {
        setError("");
        setNotice("");

        if (!name.trim()) {
            setError("कृपया Bot का नाम भरें।");
            return;
        }

        if (!flow.nodes.length) {
            setError("कम-से-कम एक Question जोड़ें।");
            return;
        }

        for (const node of flow.nodes) {

            if (node.followUpEnabled) {
                const followUpOptions = node.followUpOptions ?? [];
                const followUpType = node.followUpType ?? "buttons";
                const maxOptions = followUpType === "list" ? 10 : 3;
                const maxTitleLength = followUpType === "list" ? 24 : 20;

                if (followUpType !== "text") {
                    if (
                        followUpOptions.length === 0 ||
                        followUpOptions.length > maxOptions
                    ) {
                        setError(
                            `Follow-up में ${followUpType === "list" ? "1 से 10" : "1 से 3"} Options रखें।`
                        );
                        return;
                    }

                    const invalidOption = followUpOptions.some(
                        (option) =>
                            !option.id.trim() ||
                            !option.title.trim() ||
                            option.title.length > maxTitleLength
                    );

                    if (invalidOption) {
                        setError(
                            `Follow-up के हर Option में ID और नाम जरूरी है। नाम ${maxTitleLength} characters से अधिक न हो।`
                        );
                        return;
                    }
                }
                if (
                    !Number.isFinite(node.followUpMinutes) ||
                    (node.followUpMinutes ?? 0) < 1
                ) {
                    setError("Follow-up का समय कम-से-कम 1 मिनट रखें।");
                    return;
                }

                if (!node.followUpMessage?.trim()) {
                    setError("Follow-up चालू है, इसलिए उसका Message लिखना जरूरी है।");
                    return;
                }
            }

            if (
                !["video", "image", "document"].includes(node.type) &&
                !node.question.trim()
            ) {
                setError("हर Question का Text भरें।");
                return;
            }

            if (["image", "video", "document"].includes(node.type)) {
                if (!node.mediaUrl?.trim()) {
                    setError(
                        `${node.type === "image" ? "Image" : node.type === "video" ? "Video" : "Document"} upload करना जरूरी है।`
                    );
                    return;
                }

                if (
                    (node.type === "image" || node.type === "video") &&
                    !node.mediaCaption?.trim()
                ) {
                    setError(
                        `${node.type === "image" ? "Image" : "Video"} Caption लिखना जरूरी है।`
                    );
                    return;
                }

                const expectedMimeTypes: Record<string, string[]> = {
                    image: ["image/jpeg", "image/png"],
                    video: ["video/mp4"],
                    document: ["application/pdf"],
                };

                if (
                    node.mediaMimeType &&
                    !expectedMimeTypes[node.type].includes(node.mediaMimeType)
                ) {
                    setError("Media file का format सही नहीं है।");
                    return;
                }
            }

            if (
                (node.type === "buttons" || node.type === "list") &&
                (node.options.length === 0 ||
                    node.options.some((option) => !option.title.trim()))
            ) {
                setError("हर Button/List Option का नाम भरें।");
                return;
            }

            if (
                node.type === "buttons" &&
                node.options.length > 3
            ) {
                setError(
                    "WhatsApp Reply Buttons में अधिकतम 3 विकल्प रखें। अधिक विकल्पों के लिए List चुनें।"
                );
                return;
            }
            if (node.type === "buttons" || node.type === "list") {
                const maxTitleLength = node.type === "list" ? 24 : 20;

                const invalidTitle = node.options.some(
                    (option) =>
                        !option.title.trim() ||
                        option.title.length > maxTitleLength
                );

                if (invalidTitle) {
                    setError(
                        `हर Option का नाम जरूरी है और ${maxTitleLength} characters से अधिक नहीं होना चाहिए।`
                    );
                    return;
                }
            }

            if (node.type === "url_button") {
                const buttonText = node.urlButtonText?.trim() ?? "";
                const buttonUrl = node.urlButtonUrl?.trim() ?? "";

                if (!buttonText) {
                    setError("URL Button का नाम भरें।");
                    return;
                }

                if (buttonText.length > 20) {
                    setError("URL Button का नाम अधिकतम 20 characters का रखें।");
                    return;
                }

                try {
                    const parsedUrl = new URL(buttonUrl);

                    if (
                        parsedUrl.protocol !== "https:" ||
                        !parsedUrl.hostname.includes(".")
                    ) {
                        throw new Error("Invalid HTTPS URL");
                    }
                } catch {
                    setError("कृपया सही HTTPS URL भरें, जैसे https://ecindore.com/");
                    return;
                }
            }
            const invalidNext = node.options.some(
                (option) =>
                    option.nextNodeId !== "" &&
                    option.nextNodeId !== "__END__" &&
                    !flow.nodes.some((target) => target.id === option.nextNodeId)
            );

            if (invalidNext) {
                setError("एक या अधिक Options का अगला Question मौजूद नहीं है।");
                return;
            }
        }

        // Global Follow-up Validation
        for (const item of flow.globalFollowUps ?? []) {
            if (
                !Number.isFinite(item.minutes) ||
                item.minutes < 1 ||
                item.minutes > 43200
            ) {
                setError(
                    "Global Follow-up का समय 1 से 43200 मिनट के बीच रखें।"
                );
                return;
            }

            if (!item.message.trim()) {
                setError(
                    "हर Global Follow-up का Message लिखना जरूरी है।"
                );
                return;
            }

            if (item.type !== "text") {
                const maxOptions = item.type === "list" ? 10 : 3;
                const maxTitleLength = item.type === "list" ? 24 : 20;

                if (
                    item.options.length < 1 ||
                    item.options.length > maxOptions
                ) {
                    setError(
                        `Global Follow-up में ${item.type === "list" ? "1 से 10" : "1 से 3"} Options रखें।`
                    );
                    return;
                }

                const invalidOption = item.options.some(
                    (option) =>
                        !option.id.trim() ||
                        !option.title.trim() ||
                        option.title.trim().length > maxTitleLength ||
                        !option.nextNodeId ||
                        (
                            option.nextNodeId !== "__END__" &&
                            !flow.nodes.some(
                                (node) => node.id === option.nextNodeId
                            )
                        )
                );
                if (invalidOption) {
                    setError(
                        `Global Follow-up के हर Option का नाम जरूरी है और ${maxTitleLength} characters से अधिक नहीं होना चाहिए।`
                    );
                    return;
                }
            }
        }

        if (
            startMode === "automatic" ||
            (
                startMode === "both" &&
                !selectedTemplateId
            )
        ) {
            if (!triggerKeyword.trim()) {
                setError(
                    "Automatic Start के लिए Trigger Keyword भरें।"
                );
                return;
            }
        }

        setSaving(true);

        const payload = {
            name: name.trim(),
            description: description.trim(),
            status,
            start_mode: startMode,
            trigger_keyword: triggerKeyword.trim(),
            flow,
            source_template_id: selectedTemplateId || null,
            updated_at: new Date().toISOString(),
        };

        const result = editingId
            ? await supabase
                .from("whatsapp_bot_templates")
                .update(payload)
                .eq("id", editingId)
                .select()
                .single()
            : await supabase
                .from("whatsapp_bot_templates")
                .insert(payload)
                .select()
                .single();

        if (result.error) {
            setError(result.error.message);
            setSaving(false);
            return;
        }

        setSaving(false);
        setNotice("Bot सफलतापूर्वक Save हो गया।");
        await loadBots();
        setView("templates");
    }

    async function duplicateBot(bot: BotTemplate) {
        setError("");
        const { error: insertError } = await supabase
            .from("whatsapp_bot_templates")
            .insert({
                name: `${bot.name} Copy`,
                description: bot.description,
                status: "draft",
                start_mode: bot.start_mode,
                trigger_keyword: bot.trigger_keyword,
                source_template_id: null,
                flow: bot.flow,
            });

        if (insertError) {
            setError(insertError.message);
            return;
        }

        setNotice("Bot की Copy बना दी गई।");
        await loadBots();
    }

    async function changeStatus(bot: BotTemplate) {
        const nextStatus: BotStatus =
            bot.status === "active" ? "paused" : "active";

        const { error: updateError } = await supabase
            .from("whatsapp_bot_templates")
            .update({
                status: nextStatus,
                updated_at: new Date().toISOString(),
            })
            .eq("id", bot.id);

        if (updateError) {
            setError(updateError.message);
            return;
        }

        setNotice(`Bot ${nextStatus === "active" ? "Active" : "Paused"} है।`);
        await loadBots();
    }


    async function deleteBot(bot: BotTemplate) {
        if (
            !window.confirm(
                `"${bot.name}" को Delete करना है?\n\nइस bot के सभी sessions भी delete होंगे। यह action वापस नहीं किया जा सकेगा।`
            )
        ) {
            return;
        }

        setError("");
        setNotice("");

        const { data, error: deleteError } = await supabase.rpc(
            "delete_whatsapp_bot",
            { p_bot_id: bot.id }
        );

        if (deleteError) {
            setError(`Bot delete नहीं हुआ: ${deleteError.message}`);
            return;
        }

        if (!data?.success) {
            setError("Bot delete नहीं हुआ। कृपया दोबारा जाँचें।");
            return;
        }

        setNotice("Bot और उसके sessions delete कर दिए गए।");
        await loadBots();
    }


    const activeCount = bots.filter((bot) => bot.status === "active").length;
    const draftCount = bots.filter((bot) => bot.status === "draft").length;

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-6">
            <div className="mx-auto max-w-7xl space-y-6">
                <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                            Bot Manager
                            {view === "templates" && (
                                <span className="ml-2 text-lg font-semibold text-slate-500">
                                    ({bots.length})
                                </span>
                            )}
                        </h1>
                    </div>

                    {view === "templates" ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative w-full sm:w-56">
                                <Search
                                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                    size={17}
                                />
                                <input
                                    className={`${field} pl-9`}
                                    placeholder="Search bots..."
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                />
                            </div>

                            <Link
                                href="/admin/whatsapp/bots/settings"
                                className={secondary}
                            >
                                <Settings2 size={17} />
                                Automation Settings
                            </Link>

                            <button className={primary} onClick={resetBuilder}>
                                <Plus size={18} />
                                Create New Bot
                            </button>
                        </div>
                    ) : (
                        <button
                            className={secondary}
                            onClick={() => {
                                setView("templates");
                                setError("");
                            }}
                        >
                            Back to Templates
                        </button>
                    )}
                </header>

                {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                {notice && view === "templates" && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                        {notice}
                    </div>
                )}

                {view === "templates" ? (
                    <>



                        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {loading ? (
                                <div className={`${card} col-span-full flex items-center justify-center gap-2 p-12 text-sm text-slate-500`}>
                                    <LoaderCircle className="animate-spin" size={20} />
                                    Loading bots...
                                </div>
                            ) : filteredBots.length === 0 ? (
                                <div className={`${card} col-span-full p-12 text-center`}>
                                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                                        <Workflow size={28} />
                                    </div>
                                    <h3 className="font-semibold text-slate-900">
                                        अभी कोई Bot नहीं है
                                    </h3>
                                    <p className="mt-1 text-sm text-slate-500">
                                        अपना पहला Bot बनाएँ और उसे Template के रूप में Save करें।
                                    </p>
                                    <button className={`${primary} mt-4`} onClick={resetBuilder}>
                                        <Plus size={17} /> Create First Bot
                                    </button>
                                </div>
                            ) : (
                                filteredBots.map((bot) => {
                                    const isApprovedBot = Boolean(bot.source_template_id);
                                    const firstNode = bot.flow?.nodes?.[0];
                                    return (
                                        <div
                                            key={bot.id}
                                            onClick={() => editBot(bot)}
                                            className={`${card} flex min-h-[210px] cursor-pointer flex-col p-4 transition hover:-translate-y-1 hover:border-emerald-300 hover:shadow-md`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <div
                                                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${isApprovedBot
                                                            ? "bg-violet-100 text-violet-700"
                                                            : "bg-emerald-100 text-emerald-700"
                                                            }`}
                                                        title={isApprovedBot ? "Approved Template Bot" : "Normal Bot"}
                                                    >
                                                        <Bot size={22} />
                                                    </div>

                                                    <div className="min-w-0">
                                                        <h3 className="truncate text-sm font-bold text-slate-900" title={bot.name}>
                                                            {bot.name}
                                                        </h3>
                                                        <div className="mt-1">
                                                            <StatusBadge status={bot.status} />
                                                        </div>
                                                    </div>
                                                </div>

                                                {isApprovedBot && (
                                                    <span className="shrink-0 rounded-full bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700">
                                                        Template
                                                    </span>
                                                )}
                                            </div>

                                            <p
                                                className="mt-2 line-clamp-3 text-xs leading-5 text-slate-500"
                                                title={bot.description || "No description"}
                                            >
                                                {bot.description || "No description"}
                                            </p>
                                            <div className="mt-3 min-h-7">
                                                {bot.trigger_keyword?.trim() ? (
                                                    <span
                                                        className="inline-flex max-w-full items-center truncate rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700"
                                                        title={bot.trigger_keyword}
                                                    >
                                                        <Zap size={13} className="mr-1 shrink-0" />
                                                        {bot.trigger_keyword}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-slate-400">
                                                        No trigger keyword
                                                    </span>
                                                )}
                                            </div>
                                            <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-3">


                                                {firstNode ? (
                                                    <>
                                                        <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-slate-700">
                                                            {firstNode.question || "Question not added"}
                                                        </p>

                                                        {(firstNode.type === "buttons" || firstNode.type === "list") &&
                                                            firstNode.options?.length > 0 && (
                                                                <div className="mt-3 flex flex-wrap gap-1.5">
                                                                    {firstNode.options.map((option) => (
                                                                        <span
                                                                            key={option.id}
                                                                            className="inline-flex items-center rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] font-medium text-emerald-700"
                                                                        >
                                                                            ↩ {option.title}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}

                                                        {firstNode.type === "url_button" &&
                                                            firstNode.urlButtonText && (
                                                                <div className="mt-3">
                                                                    <span className="inline-flex rounded-lg border border-blue-200 bg-white px-2 py-1 text-[10px] font-medium text-blue-700">
                                                                        ↗ {firstNode.urlButtonText}
                                                                    </span>
                                                                </div>
                                                            )}
                                                    </>
                                                ) : (
                                                    <p className="text-xs text-slate-400">No question added</p>
                                                )}
                                            </div>


                                            <div className="mt-auto flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                                                <button
                                                    type="button"
                                                    className={secondary}
                                                    title="Duplicate"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        void duplicateBot(bot);
                                                    }}
                                                >
                                                    <Copy size={15} />
                                                </button>

                                                <button
                                                    type="button"
                                                    className={secondary}
                                                    title={bot.status === "active" ? "Pause" : "Activate"}
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        void changeStatus(bot);
                                                    }}
                                                >
                                                    {bot.status === "active" ? (
                                                        <CirclePause size={15} />
                                                    ) : (
                                                        <Check size={15} />
                                                    )}
                                                </button>

                                                <button
                                                    type="button"
                                                    className="inline-flex items-center justify-center rounded-xl border border-red-100 p-2.5 text-red-600 hover:bg-red-50"
                                                    title="Delete"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        void deleteBot(bot);
                                                    }}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </section>



                    </>
                ) : (
                    <div className="space-y-5">
                        <section className={`${card} p-5`}>
                            <div className="mb-5 flex items-center gap-3">


                            </div>

                            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                                <label className="space-y-1.5 text-sm font-medium text-slate-700">
                                    Bot Name *
                                    <input
                                        className={field}
                                        value={name}
                                        onChange={(event) => setName(event.target.value)}
                                        placeholder="e.g. Admission Enquiry"
                                    />
                                </label>



                                <label className="space-y-1.5 text-sm font-medium text-slate-700">
                                    Description
                                    <input
                                        className={field}
                                        value={description}
                                        onChange={(event) => setDescription(event.target.value)}
                                        placeholder="यह Bot किस काम के लिए है?"
                                    />
                                </label>


                                <label className="space-y-1.5 text-sm font-medium text-slate-700">
                                    Approved WhatsApp Template
                                    <select
                                        className={field}
                                        value={selectedTemplateId}
                                        onChange={(event) => {
                                            const templateId = event.target.value;

                                            if (!templateId) return;
                                            
                                            setSelectedTemplateId(templateId);



                                            const template = approvedTemplates.find(
                                                (item) => item.id === templateId
                                            );

                                            if (!template) return;



                                            const components = template.components ?? [];
                                            const body = components.find(
                                                (item: any) => item.type === "BODY"
                                            );
                                            const buttonsComponent = components.find(
                                                (item: any) => item.type === "BUTTONS"
                                            );

                                            const quickReplies = (
                                                buttonsComponent?.buttons ?? []
                                            ).filter(
                                                (item: any) => item.type === "QUICK_REPLY"
                                            );

                                            const firstNodeId = makeId();

                                            setFlow((current) => ({
                                                ...current,
                                                nodes: [
                                                    {
                                                        id: firstNodeId,
                                                        question: body?.text ?? "",
                                                        type: quickReplies.length > 0 ? "buttons" : "text",
                                                        options: quickReplies.slice(0, 3).map((item: any) => ({
                                                            id: makeId(),
                                                            title: item.text,
                                                            nextNodeId: "",
                                                        })),
                                                    },
                                                    ...current.nodes.slice(1),
                                                ],
                                                globalFollowUps: current.globalFollowUps ?? [],
                                            }));
                                            setExpandedNodeId(firstNodeId);


                                        }}
                                    >
                                        <option value="">Select approved template</option>
                                        {approvedTemplates.map((template) => (
                                            <option key={template.id} value={template.id}>
                                                {template.template_name} ({template.language_code})
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="space-y-1.5 text-sm font-medium text-slate-700">
                                    Bot Start Mode
                                    <select
                                        className={field}
                                        value={startMode}
                                        onChange={(event) =>
                                            setStartMode(event.target.value as StartMode)
                                        }
                                    >
                                        <option value="manual">Manual</option>
                                        <option value="automatic">Automatic</option>
                                        <option value="both">Both</option>
                                    </select>
                                </label>
                                <label className="space-y-1.5 text-sm font-medium text-slate-700">
                                    Status
                                    <select
                                        className={field}
                                        value={status}
                                        onChange={(event) =>
                                            setStatus(event.target.value as BotStatus)
                                        }
                                    >
                                        <option value="draft">Draft</option>
                                        <option value="active">Active</option>
                                        <option value="paused">Paused</option>
                                    </select>
                                </label>
                            </div>

                            {(startMode === "automatic" || startMode === "both") && (
                                <label className="mt-4 block space-y-1.5 text-sm font-medium text-slate-700">
                                    Trigger Keyword
                                    <input
                                        className={field}
                                        value={triggerKeyword}
                                        onChange={(event) =>
                                            setTriggerKeyword(event.target.value)
                                        }
                                        placeholder="Phrases या words ko # se alag karein"
                                    />

                                </label>
                            )}
                        </section>


                        <section className={`${card} overflow-hidden`}>
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                                <div>
                                    <h2 className="font-bold text-slate-900">
                                        Bot Flow Builder
                                    </h2>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setBuilderTab("form");
                                            setGlobalFollowUpModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-100"
                                    >
                                        <Activity size={16} />
                                        Global Follow-up
                                        <span className="rounded-full bg-violet-200 px-2 py-0.5 text-xs">
                                            {(flow.globalFollowUps ?? []).length}
                                        </span>
                                    </button>

                                    <div className="flex rounded-xl bg-slate-100 p-1">
                                        <button
                                            type="button"
                                            onClick={() => setBuilderTab("form")}
                                            className={`rounded-lg px-3 py-2 text-sm font-medium ${builderTab === "form"
                                                ? "bg-white text-slate-900 shadow-sm"
                                                : "text-slate-500"
                                                }`}
                                        >
                                            Form Builder
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setBuilderTab("flow")}
                                            className={`rounded-lg px-3 py-2 text-sm font-medium ${builderTab === "flow"
                                                ? "bg-white text-slate-900 shadow-sm"
                                                : "text-slate-500"
                                                }`}
                                        >
                                            Visual Flow
                                        </button>
                                    </div>
                                </div>
                            </div>


                            {builderTab === "form" ? (
                                <div className="space-y-4 p-4">


                                    {/* Global Follow-up Settings */}
                                    {globalFollowUpModalOpen && (
                                        <div
                                            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 md:p-6"
                                            onClick={() => setGlobalFollowUpModalOpen(false)}
                                        >
                                            <div
                                                className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
                                                onClick={(event) => event.stopPropagation()}
                                            >
                                                <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-violet-100 bg-white p-4">
                                                    <div>
                                                        <h3 className="font-bold text-violet-900">
                                                            Global Follow-up Sequence
                                                        </h3>

                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-3">
                                                        <div className="flex items-center gap-2 whitespace-nowrap">
                                                            <label className="whitespace-nowrap text-sm font-semibold text-violet-900">
                                                                Common Duration
                                                            </label>

                                                            <input
                                                                type="number"
                                                                min="1"
                                                                max="43200"
                                                                className={`${field} w-20`}
                                                                value={flow.globalFollowUpDefaultMinutes ?? 60}
                                                                onChange={(event) => {
                                                                    const minutes = Math.min(
                                                                        43200,
                                                                        Math.max(1, Number(event.target.value) || 1)
                                                                    );

                                                                    setFlow((current) => ({
                                                                        ...current,
                                                                        globalFollowUpDefaultMinutes: minutes,
                                                                        globalFollowUps: (current.globalFollowUps ?? []).map((item) => ({
                                                                            ...item,
                                                                            minutes,
                                                                        })),
                                                                    }));
                                                                }}
                                                            />

                                                            <span className="whitespace-nowrap text-xs text-slate-500">
                                                                Minutes
                                                            </span>
                                                        </div>

                                                        <button
                                                            type="button"
                                                            onClick={() => setGlobalFollowUpModalOpen(false)}
                                                            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                                                        >
                                                            Close ✕
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="p-4">

                                                    {(flow.globalFollowUps ?? []).length === 0 ? (
                                                        <div className="rounded-xl border border-dashed border-violet-200 bg-white p-4 text-center">
                                                            <p className="mb-3 text-sm text-slate-500">
                                                                अभी कोई Global Follow-up नहीं जोड़ा गया है।
                                                            </p>
                                                            <button
                                                                type="button"
                                                                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
                                                                onClick={() =>
                                                                    setFlow((current) => ({
                                                                        ...current,
                                                                        globalFollowUps: [
                                                                            ...(current.globalFollowUps ?? []),
                                                                            {
                                                                                id: makeId(),
                                                                                minutes: current.globalFollowUpDefaultMinutes ?? 60,
                                                                                message: "",
                                                                                type: "text",
                                                                                options: [],
                                                                            },
                                                                        ],
                                                                    }))
                                                                }
                                                            >
                                                                <Plus size={15} className="mr-1 inline" />
                                                                Add Follow-up
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="overflow-x-auto">
                                                            <div className="min-w-[850px]">
                                                                <div className="grid grid-cols-[55px_110px_165px_minmax(250px,1fr)_40px_auto] items-center gap-2 border-b border-violet-200 px-2 pb-2 text-xs font-bold text-slate-600">
                                                                    <div>No.</div>
                                                                    <div>Duration</div>
                                                                    <div>Type</div>
                                                                    <div>Message</div>
                                                                    <div></div>
                                                                    <div>Action</div>
                                                                </div>

                                                                <div className="space-y-2 pt-2">
                                                                    {(flow.globalFollowUps ?? []).map((item, index) => (
                                                                        <div key={item.id}>
                                                                            <div className="grid grid-cols-[55px_110px_165px_minmax(250px,1fr)_40px_auto] items-center gap-2 rounded-lg border border-violet-100 bg-white p-2">
                                                                                <div className="text-sm font-semibold text-slate-700">
                                                                                    {index + 1}
                                                                                </div>

                                                                                <div>
                                                                                    <div className="flex items-center gap-1">
                                                                                        <input
                                                                                            type="number"
                                                                                            min="1"
                                                                                            max="43200"
                                                                                            className={`${field} px-2`}
                                                                                            value={item.minutes}
                                                                                            onChange={(event) =>
                                                                                                setFlow((current) => ({
                                                                                                    ...current,
                                                                                                    globalFollowUps: (
                                                                                                        current.globalFollowUps ?? []
                                                                                                    ).map((step) =>
                                                                                                        step.id === item.id
                                                                                                            ? {
                                                                                                                ...step,
                                                                                                                minutes: Math.max(
                                                                                                                    1,
                                                                                                                    Number(event.target.value) || 1
                                                                                                                ),
                                                                                                            }
                                                                                                            : step
                                                                                                    ),
                                                                                                }))
                                                                                            }
                                                                                        />
                                                                                        <span className="text-xs text-slate-500">min</span>
                                                                                    </div>
                                                                                </div>

                                                                                <select
                                                                                    className={field}
                                                                                    value={item.type}
                                                                                    onChange={(event) =>
                                                                                        setFlow((current) => ({
                                                                                            ...current,
                                                                                            globalFollowUps: (
                                                                                                current.globalFollowUps ?? []
                                                                                            ).map((step) =>
                                                                                                step.id === item.id
                                                                                                    ? {
                                                                                                        ...step,
                                                                                                        type: event.target.value as GlobalFollowUpStep["type"],
                                                                                                        options:
                                                                                                            event.target.value === "text"
                                                                                                                ? []
                                                                                                                : step.options,
                                                                                                    }
                                                                                                    : step
                                                                                            ),
                                                                                        }))
                                                                                    }
                                                                                >
                                                                                    <option value="text">Normal Text</option>
                                                                                    <option value="buttons">Reply Buttons</option>
                                                                                    <option value="list">List Message</option>
                                                                                </select>

                                                                                <textarea
                                                                                    rows={2}
                                                                                    className={`${field} min-h-[72px] resize-y`}
                                                                                    value={item.message}
                                                                                    placeholder="Message लिखें..."
                                                                                    onChange={(event) =>
                                                                                        setFlow((current) => ({
                                                                                            ...current,
                                                                                            globalFollowUps: (
                                                                                                current.globalFollowUps ?? []
                                                                                            ).map((step) =>
                                                                                                step.id === item.id
                                                                                                    ? {
                                                                                                        ...step,
                                                                                                        message: event.target.value,
                                                                                                    }
                                                                                                    : step
                                                                                            ),
                                                                                        }))
                                                                                    }
                                                                                />

                                                                                <button
                                                                                    type="button"
                                                                                    className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                                                                                    title="Delete Follow-up"
                                                                                    onClick={() =>
                                                                                        setFlow((current) => ({
                                                                                            ...current,
                                                                                            globalFollowUps: (
                                                                                                current.globalFollowUps ?? []
                                                                                            ).filter((step) => step.id !== item.id),
                                                                                        }))
                                                                                    }
                                                                                >
                                                                                    <Trash2 size={16} />
                                                                                </button>

                                                                                {index === (flow.globalFollowUps ?? []).length - 1 ? (
                                                                                    <button
                                                                                        type="button"
                                                                                        className="whitespace-nowrap rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700"
                                                                                        onClick={() =>
                                                                                            setFlow((current) => ({
                                                                                                ...current,
                                                                                                globalFollowUps: [
                                                                                                    ...(current.globalFollowUps ?? []),
                                                                                                    {
                                                                                                        id: makeId(),
                                                                                                        minutes: current.globalFollowUpDefaultMinutes ?? 60,
                                                                                                        message: "",
                                                                                                        type: "text",
                                                                                                        options: [],
                                                                                                    },
                                                                                                ],
                                                                                            }))
                                                                                        }
                                                                                    >
                                                                                        <Plus size={14} className="mr-1 inline" />
                                                                                        Add Follow-up
                                                                                    </button>
                                                                                ) : (
                                                                                    <div />
                                                                                )}
                                                                            </div>

                                                                            {item.type !== "text" && (
                                                                                <div className="ml-[55px] mt-2 space-y-2 rounded-lg border border-violet-100 bg-white p-3">
                                                                                    <div className="flex items-center justify-between">
                                                                                        <p className="text-xs font-semibold text-slate-700">
                                                                                            Reply Options
                                                                                        </p>

                                                                                        <button
                                                                                            type="button"
                                                                                            className="rounded-lg border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50"
                                                                                            disabled={
                                                                                                item.options.length >=
                                                                                                (item.type === "list" ? 10 : 3)
                                                                                            }
                                                                                            onClick={() =>
                                                                                                setFlow((current) => ({
                                                                                                    ...current,
                                                                                                    globalFollowUps: (
                                                                                                        current.globalFollowUps ?? []
                                                                                                    ).map((step) =>
                                                                                                        step.id === item.id
                                                                                                            ? {
                                                                                                                ...step,
                                                                                                                options: [
                                                                                                                    ...step.options,
                                                                                                                    {
                                                                                                                        id: makeId(),
                                                                                                                        title: "",
                                                                                                                        nextNodeId: "",
                                                                                                                    },
                                                                                                                ],
                                                                                                            }
                                                                                                            : step
                                                                                                    ),
                                                                                                }))
                                                                                            }
                                                                                        >
                                                                                            <Plus size={13} className="mr-1 inline" />
                                                                                            Add Option
                                                                                        </button>
                                                                                    </div>

                                                                                    {item.options.map((option) => (
                                                                                        <div
                                                                                            key={option.id}
                                                                                            className="grid grid-cols-[minmax(150px,1fr)_minmax(200px,1fr)_35px] items-center gap-2"
                                                                                        >
                                                                                            <input
                                                                                                className={field}
                                                                                                value={option.title}
                                                                                                maxLength={item.type === "list" ? 24 : 20}
                                                                                                placeholder="Option text"
                                                                                                onChange={(event) =>
                                                                                                    setFlow((current) => ({
                                                                                                        ...current,
                                                                                                        globalFollowUps: (
                                                                                                            current.globalFollowUps ?? []
                                                                                                        ).map((step) =>
                                                                                                            step.id === item.id
                                                                                                                ? {
                                                                                                                    ...step,
                                                                                                                    options: step.options.map((opt) =>
                                                                                                                        opt.id === option.id
                                                                                                                            ? {
                                                                                                                                ...opt,
                                                                                                                                title: event.target.value,
                                                                                                                            }
                                                                                                                            : opt
                                                                                                                    ),
                                                                                                                }
                                                                                                                : step
                                                                                                        ),
                                                                                                    }))
                                                                                                }
                                                                                            />

                                                                                            <select
                                                                                                className={field}
                                                                                                value={option.nextNodeId ?? ""}
                                                                                                onChange={(event) =>
                                                                                                    setFlow((current) => ({
                                                                                                        ...current,
                                                                                                        globalFollowUps: (
                                                                                                            current.globalFollowUps ?? []
                                                                                                        ).map((step) =>
                                                                                                            step.id === item.id
                                                                                                                ? {
                                                                                                                    ...step,
                                                                                                                    options: step.options.map((opt) =>
                                                                                                                        opt.id === option.id
                                                                                                                            ? {
                                                                                                                                ...opt,
                                                                                                                                nextNodeId: event.target.value,
                                                                                                                            }
                                                                                                                            : opt
                                                                                                                    ),
                                                                                                                }
                                                                                                                : step
                                                                                                        ),
                                                                                                    }))
                                                                                                }
                                                                                            >
                                                                                                <option value="">Select Next Question</option>
                                                                                                <option value="__END__">End / No next question</option>
                                                                                                {flow.nodes.map((target, targetIndex) => (
                                                                                                    <option key={target.id} value={target.id}>
                                                                                                        {`Q${targetIndex + 1} - ${target.questionName?.trim() || `Question ${targetIndex + 1}`}`}
                                                                                                    </option>
                                                                                                ))}
                                                                                            </select>

                                                                                            <button
                                                                                                type="button"
                                                                                                className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                                                                                                title="Remove Option"
                                                                                                onClick={() =>
                                                                                                    setFlow((current) => ({
                                                                                                        ...current,
                                                                                                        globalFollowUps: (
                                                                                                            current.globalFollowUps ?? []
                                                                                                        ).map((step) =>
                                                                                                            step.id === item.id
                                                                                                                ? {
                                                                                                                    ...step,
                                                                                                                    options: step.options.filter(
                                                                                                                        (opt) => opt.id !== option.id
                                                                                                                    ),
                                                                                                                }
                                                                                                                : step
                                                                                                        ),
                                                                                                    }))
                                                                                                }
                                                                                            >
                                                                                                <Trash2 size={16} />
                                                                                            </button>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}


                                    {flow.nodes.map((node, index) => (
                                        <div
                                            id={`bot-question-${node.id}`}
                                            onClick={(event) => {
                                                const target = event.target as HTMLElement;

                                                if (
                                                    target.closest(
                                                        'button, input, textarea, select, a, [data-no-card-toggle="true"]'
                                                    )
                                                ) {
                                                    return;
                                                }

                                                setExpandedNodeId(
                                                    expandedNodeId === node.id ? null : node.id
                                                );
                                            }}
                                            key={node.id}
                                            onDragOver={(event) => {
                                                event.preventDefault();
                                                event.dataTransfer.dropEffect = "move";
                                            }}
                                            onDrop={(event) => {
                                                event.preventDefault();

                                                if (draggedNodeId) {
                                                    moveNode(draggedNodeId, node.id);
                                                }
                                            }}
                                            className={`relative min-h-[180px] rounded-2xl border p-4 pl-12 transition ${draggedNodeId === node.id
                                                ? "border-emerald-400 bg-emerald-50 opacity-50"
                                                : getQuestionStatus(node, flow.nodes) === "pending"
                                                    ? "border-amber-300 bg-amber-50/50"
                                                    : getQuestionStatus(node, flow.nodes) === "connected"
                                                        ? "border-emerald-300 bg-emerald-50/30"
                                                        : getQuestionStatus(node, flow.nodes) === "end"
                                                            ? "border-slate-300 bg-slate-100/70"
                                                            : "border-blue-200 bg-blue-50/30"
                                                }`}
                                        >

                                            <div
                                                data-no-card-toggle="true"
                                                draggable
                                                title="Drag to reorder question"
                                                onDragStart={(event) => {
                                                    event.stopPropagation();
                                                    setDraggedNodeId(node.id);
                                                    event.dataTransfer.effectAllowed = "move";
                                                    event.dataTransfer.setData("text/plain", node.id);
                                                }}
                                                onDragEnd={() => setDraggedNodeId(null)}
                                                className={`group absolute inset-y-0 left-0 flex w-10 flex-col items-center justify-between rounded-l-2xl py-3 cursor-grab active:cursor-grabbing ${getQuestionStatus(node, flow.nodes) === "pending"
                                                    ? "bg-amber-100 text-amber-800"
                                                    : getQuestionStatus(node, flow.nodes) === "connected"
                                                        ? "bg-emerald-100 text-emerald-800"
                                                        : getQuestionStatus(node, flow.nodes) === "end"
                                                            ? "bg-slate-200 text-slate-700"
                                                            : "bg-blue-100 text-blue-800"
                                                    }`}
                                            >
                                                {/* Question Number */}
                                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-current bg-white/70 text-sm font-bold">
                                                    {index + 1}
                                                </span>

                                                {/* Fixed Move Icon */}
                                                <GripVertical
                                                    size={20}
                                                    className="shrink-0 opacity-70"
                                                />

                                                {/* Question Actions */}
                                                <div className="flex shrink-0 flex-col items-center gap-1">
                                                    <button
                                                        type="button"
                                                        data-no-card-toggle="true"
                                                        title="Duplicate Question"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            duplicateNode(node.id);
                                                        }}
                                                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-blue-600 hover:bg-blue-100"
                                                    >
                                                        <Copy size={15} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        data-no-card-toggle="true"
                                                        title="Follow-up Settings"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setFollowUpModalNodeId(node.id);
                                                        }}
                                                        className={`flex h-7 w-7 items-center justify-center rounded-lg bg-white ${node.followUpEnabled
                                                            ? "text-emerald-600 hover:bg-emerald-100"
                                                            : "text-slate-600 hover:bg-slate-100"
                                                            }`}
                                                    >
                                                        <Activity size={15} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        data-no-card-toggle="true"
                                                        disabled={index === 0 && Boolean(selectedTemplateId)}
                                                        title="Delete Question"
                                                        onClick={(event) => {
                                                            event.stopPropagation();

                                                            const confirmed = window.confirm(
                                                                `क्या आप "${node.questionName?.trim() || `Question ${index + 1}`}" को Delete करना चाहते हैं?\n\nइस Question से जुड़े Child Connections भी हट जाएँगे। यह Action वापस नहीं किया जा सकेगा।`
                                                            );

                                                            if (!confirmed) return;

                                                            deleteNode(node.id);
                                                        }}
                                                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-red-600 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-30"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="mb-4 flex items-center justify-between gap-3">

                                                <div
                                                    role="button"
                                                    tabIndex={0}
                                                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                                                    onClick={() =>
                                                        setExpandedNodeId(
                                                            expandedNodeId === node.id ? null : node.id
                                                        )
                                                    }
                                                    onKeyDown={(event) => {
                                                        if (event.target !== event.currentTarget) return;

                                                        if (event.key === "Enter" || event.key === " ") {
                                                            event.preventDefault();
                                                            setExpandedNodeId(
                                                                expandedNodeId === node.id ? null : node.id
                                                            );
                                                        }
                                                    }}
                                                >


                                                    <div className="min-w-0 flex-1">

                                                        <div className="space-y-1.5">
                                                            {(() => {
                                                                const parentQuestions = flow.nodes.flatMap((source, sourceIndex) =>
                                                                    source.options.some((option) => option.nextNodeId === node.id)
                                                                        ? [{
                                                                            id: source.id,
                                                                            number: sourceIndex + 1,
                                                                            name: source.questionName?.trim() || "",
                                                                        }]
                                                                        : []
                                                                );

                                                                const childQuestions = node.options
                                                                    .map((option) => {
                                                                        const childIndex = flow.nodes.findIndex(
                                                                            (child) => child.id === option.nextNodeId
                                                                        );

                                                                        if (childIndex === -1) return null;

                                                                        const child = flow.nodes[childIndex];

                                                                        return {
                                                                            id: child.id,
                                                                            number: childIndex + 1,
                                                                            name: child.questionName?.trim() || "",
                                                                        };
                                                                    })
                                                                    .filter((child): child is NonNullable<typeof child> => child !== null)
                                                                    .filter((child, index, array) =>
                                                                        array.findIndex((item) => item.id === child.id) === index
                                                                    );

                                                                const renderQuestionLink = (
                                                                    linkedQuestion: {
                                                                        id: string;
                                                                        number: number;
                                                                        name: string;
                                                                    }
                                                                ) => (
                                                                    <button
                                                                        key={linkedQuestion.id}
                                                                        type="button"
                                                                        title={`Go to Question ${linkedQuestion.number}`}
                                                                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold transition ${getQuestionStatus(node, flow.nodes) === "pending"
                                                                            ? "border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200"
                                                                            : getQuestionStatus(node, flow.nodes) === "connected"
                                                                                ? "border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                                                                                : getQuestionStatus(node, flow.nodes) === "end"
                                                                                    ? "border-slate-300 bg-slate-200 text-slate-800 hover:bg-slate-300"
                                                                                    : "border-blue-300 bg-blue-100 text-blue-900 hover:bg-blue-200"
                                                                            }`}
                                                                        onClick={(event) => {
                                                                            event.stopPropagation();
                                                                            setExpandedNodeId(linkedQuestion.id);

                                                                            document
                                                                                .getElementById(`bot-question-${linkedQuestion.id}`)
                                                                                ?.scrollIntoView({
                                                                                    behavior: "smooth",
                                                                                    block: "center",
                                                                                });
                                                                        }}
                                                                    >
                                                                        {linkedQuestion.number} - {linkedQuestion.name || `Question ${linkedQuestion.number}`}
                                                                    </button>
                                                                );

                                                                return (
                                                                    <>
                                                                        {parentQuestions.length > 0 && (
                                                                            <div className="flex flex-wrap items-center gap-1">
                                                                                <span className="text-xs font-semibold text-emerald-700">
                                                                                    <ArrowUp size={14} className="inline" />
                                                                                </span>
                                                                                {parentQuestions.map((question, index) => (
                                                                                    <span key={question.id} className="inline-flex items-center gap-1">
                                                                                        {index > 0 && <span className="text-slate-400">,</span>}
                                                                                        {renderQuestionLink(question)}
                                                                                    </span>
                                                                                ))}
                                                                            </div>
                                                                        )}

                                                                        {expandedNodeId === node.id && !(index === 0 && selectedTemplateId) ? (
                                                                            <div className="flex w-full items-end gap-2">
                                                                                <div className="w-[25%] min-w-0">
                                                                                    <label className="mb-1 block text-xs font-medium text-slate-600">
                                                                                        Question Name
                                                                                    </label>
                                                                                    <input
                                                                                        className="h-10 w-full min-w-0 rounded-lg border border-emerald-300 bg-white px-2 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-100"
                                                                                        value={node.questionName ?? `Question ${index + 1}`}
                                                                                        onClick={(event) => event.stopPropagation()}
                                                                                        onChange={(event) =>
                                                                                            updateNode(node.id, {
                                                                                                questionName: event.target.value,
                                                                                            })
                                                                                        }
                                                                                        placeholder={`Question ${index + 1}`}
                                                                                    />
                                                                                </div>

                                                                                <div className="min-w-0 flex-1">
                                                                                    <label className="mb-1 block text-xs font-medium text-slate-600">
                                                                                        Reply Type
                                                                                    </label>
                                                                                    <select
                                                                                        className={`${field} h-10 min-w-0 px-2`}
                                                                                        value={node.type}
                                                                                        onClick={(event) => event.stopPropagation()}
                                                                                        onChange={(event) =>
                                                                                            updateNode(node.id, {
                                                                                                type: event.target.value as BotNode["type"],
                                                                                            })
                                                                                        }
                                                                                    >
                                                                                        <option value="buttons">Reply Buttons</option>
                                                                                        <option value="list">List Message</option>
                                                                                        <option value="text">Text Question</option>
                                                                                        <option value="url_button">URL Button</option>
                                                                                        <option value="image">Image Message</option>
                                                                                        <option value="video">Video Message</option>
                                                                                        <option value="document">Document Message</option>
                                                                                    </select>
                                                                                </div>

                                                                                {node.type === "list" && (
                                                                                    <div className="w-[25%] min-w-0">
                                                                                        <label className="mb-1 block text-xs font-medium text-slate-600">
                                                                                            List Button Text
                                                                                        </label>
                                                                                        <input
                                                                                            className="h-10 w-full min-w-0 rounded-lg border border-emerald-300 bg-white px-2 text-sm outline-none focus:ring-2 focus:ring-emerald-100"
                                                                                            value={node.listButtonText ?? "Options"}
                                                                                            maxLength={20}
                                                                                            placeholder="Options"
                                                                                            onClick={(event) => event.stopPropagation()}
                                                                                            onChange={(event) =>
                                                                                                updateNode(node.id, {
                                                                                                    listButtonText: event.target.value,
                                                                                                })
                                                                                            }
                                                                                        />
                                                                                    </div>
                                                                                )}

                                                                                {(node.type === "buttons" || node.type === "list") && (
                                                                                    <button
                                                                                        type="button"
                                                                                        className="h-10 shrink-0 rounded-xl border border-emerald-200 bg-white px-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                                                                                        onClick={(event) => {
                                                                                            event.stopPropagation();
                                                                                            addOption(node.id);
                                                                                        }}
                                                                                        disabled={node.type === "buttons" && node.options.length >= 3}
                                                                                    >
                                                                                        <Plus size={14} className="inline" /> Add
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        ) : (
                                                                            <h3 className="font-semibold text-slate-900">
                                                                                {node.questionName?.trim() || `Question ${index + 1}`}
                                                                            </h3>
                                                                        )}


                                                                    </>
                                                                );
                                                            })()}
                                                        </div>

                                                        <div className="mt-2 space-y-3">
                                                            {expandedNodeId === node.id &&
                                                                !["video", "image", "document"].includes(node.type) &&
                                                                !(index === 0 && selectedTemplateId) ? (
                                                                <textarea
                                                                    id={`bot-question-input-${node.id}`}
                                                                    className="w-full min-h-[100px] rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm leading-6 text-slate-700 outline-none focus:ring-2 focus:ring-emerald-100"
                                                                    rows={3}
                                                                    value={node.question}
                                                                    onClick={(event) => event.stopPropagation()}
                                                                    onChange={(event) =>
                                                                        updateNode(node.id, {
                                                                            question: event.target.value,
                                                                        })
                                                                    }
                                                                    placeholder="ग्राहक को क्या प्रश्न भेजना है?"
                                                                />
                                                            ) : node.type === "video" ? null : (
                                                                <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
                                                                    {index === 0 && selectedTemplateId
                                                                        ? (() => {
                                                                            const template = approvedTemplates.find(
                                                                                (item) => item.id === selectedTemplateId
                                                                            );

                                                                            const header = template?.components?.find(
                                                                                (item: any) => item.type === "HEADER"
                                                                            );

                                                                            const body = template?.components?.find(
                                                                                (item: any) => item.type === "BODY"
                                                                            );

                                                                            const footer = template?.components?.find(
                                                                                (item: any) => item.type === "FOOTER"
                                                                            );

                                                                            return [
                                                                                header?.format === "TEXT" ? header.text : "",
                                                                                body?.text ?? node.question,
                                                                                footer?.text ?? "",
                                                                            ].filter(Boolean).join("\n\n");
                                                                        })()
                                                                        : node.question.trim() || "Question text यहाँ लिखें"}
                                                                </p>
                                                            )}

                                                            {expandedNodeId !== node.id &&
                                                                (node.type === "buttons" || node.type === "list") &&
                                                                node.options.length > 0 && (
                                                                    <div className="flex flex-wrap gap-2">



                                                                        {node.options.map((option) => {
                                                                            const linkedQuestion = flow.nodes.find(
                                                                                (question) => question.id === option.nextNodeId
                                                                            );

                                                                            const isEnd = option.nextNodeId === "__END__";
                                                                            const isLinked = Boolean(linkedQuestion) || isEnd;

                                                                            const linkedQuestionIndex = linkedQuestion
                                                                                ? flow.nodes.findIndex(
                                                                                    (question) => question.id === linkedQuestion.id
                                                                                )
                                                                                : -1;

                                                                            const linkedQuestionName = linkedQuestion
                                                                                ? linkedQuestion.questionName?.trim() ||
                                                                                `Question ${linkedQuestionIndex + 1}`
                                                                                : "";

                                                                            return (
                                                                                <button
                                                                                    key={option.id}
                                                                                    type="button"
                                                                                    title={
                                                                                        linkedQuestion
                                                                                            ? `Linked to: Question ${linkedQuestionIndex + 1} - ${linkedQuestionName}`
                                                                                            : isEnd
                                                                                                ? "Linked to: End / No Next Question"
                                                                                                : ""
                                                                                    }
                                                                                    onClick={(event) => {
                                                                                        if (!linkedQuestion) return;

                                                                                        event.stopPropagation();

                                                                                        setExpandedNodeId(linkedQuestion.id);

                                                                                        document
                                                                                            .getElementById(`bot-question-${linkedQuestion.id}`)
                                                                                            ?.scrollIntoView({
                                                                                                behavior: "smooth",
                                                                                                block: "center",
                                                                                            });
                                                                                    }}
                                                                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition ${isLinked
                                                                                        ? "cursor-pointer border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                                                                                        : "border-slate-200 bg-white text-emerald-700"
                                                                                        }`}
                                                                                >
                                                                                    <span>↩</span>
                                                                                    {option.title}
                                                                                </button>
                                                                            );
                                                                        })}


                                                                    </div>
                                                                )}

                                                            {expandedNodeId !== node.id &&
                                                                node.type === "url_button" &&
                                                                node.urlButtonText?.trim() && (
                                                                    <div>
                                                                        <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-blue-700">
                                                                            ↗ {node.urlButtonText}
                                                                        </span>
                                                                    </div>
                                                                )}


                                                        </div>
                                                    </div>

                                                </div>


                                            </div>
                                            {expandedNodeId === node.id && (
                                                <>




                                                    {index === 0 &&
                                                        selectedTemplateId &&
                                                        (() => {
                                                            const template = approvedTemplates.find(
                                                                (item) => item.id === selectedTemplateId
                                                            );

                                                            const buttonsComponent = template?.components?.find(
                                                                (item: any) => item.type === "BUTTONS"
                                                            );

                                                            const templateButtons = buttonsComponent?.buttons ?? [];
                                                            const displayButtons = templateButtons.filter(
                                                                (button: any) => button.type !== "QUICK_REPLY"
                                                            );
                                                            if (displayButtons.length === 0) return null;

                                                            return (
                                                                <div className="mb-4 space-y-2">
                                                                    <p className="text-sm font-semibold text-slate-800">
                                                                        Original Template Buttons
                                                                    </p>

                                                                    {displayButtons.map((button: any, buttonIndex: number) => (
                                                                        <div
                                                                            key={`${button.type}-${buttonIndex}`}
                                                                            className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 md:grid-cols-[1fr_1fr_1.5fr]"
                                                                        >
                                                                            <input
                                                                                className={field}
                                                                                value={button.text ?? button.title ?? button.type}
                                                                                readOnly
                                                                                title="Original Template Button"
                                                                            />

                                                                            <input
                                                                                className={field}
                                                                                value={button.type}
                                                                                readOnly
                                                                                title="Button Type"
                                                                            />

                                                                            <input
                                                                                className={field}
                                                                                value={
                                                                                    button.type === "URL"
                                                                                        ? button.url ?? ""
                                                                                        : button.type === "PHONE_NUMBER"
                                                                                            ? button.phone_number ?? ""
                                                                                            : ""
                                                                                }
                                                                                readOnly
                                                                                title="Button Action"
                                                                                placeholder="No URL or phone number"
                                                                            />
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            );
                                                        })()}
                                                    {node.type === "url_button" && (
                                                        <div className="mb-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                                                            <p className="text-sm font-semibold text-slate-800">
                                                                URL Button Settings
                                                            </p>

                                                            <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                URL Button Text
                                                                <input
                                                                    className={field}
                                                                    value={node.urlButtonText ?? ""}
                                                                    onChange={(event) =>
                                                                        updateNode(node.id, {
                                                                            urlButtonText: event.target.value,
                                                                        })
                                                                    }
                                                                    maxLength={20}
                                                                    placeholder="Visit Website"
                                                                />
                                                                <span className="block text-xs text-slate-500">
                                                                    {(node.urlButtonText ?? "").length}/20 characters
                                                                </span>
                                                            </label>

                                                            <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                Button URL
                                                                <input
                                                                    className={field}
                                                                    type="url"
                                                                    value={node.urlButtonUrl ?? ""}
                                                                    onChange={(event) =>
                                                                        updateNode(node.id, {
                                                                            urlButtonUrl: event.target.value,
                                                                        })
                                                                    }
                                                                    placeholder="https://ecindore.com/"
                                                                />
                                                            </label>

                                                            <p className="text-xs text-slate-500">
                                                                यह Bot Builder का preview/configuration है। WhatsApp पर
                                                                URL Button भेजने की functionality अलग चरण में जोड़ी जाएगी।
                                                            </p>
                                                        </div>
                                                    )}
                                                    {["image", "video", "document"].includes(node.type) && (
                                                        <div className="mb-4 space-y-3 rounded-xl border border-purple-200 bg-purple-50/50 p-4">
                                                            <p className="text-sm font-semibold text-slate-800">
                                                                {node.type === "image"
                                                                    ? "Image Message Settings"
                                                                    : node.type === "video"
                                                                        ? "Video Message Settings"
                                                                        : "Document Message Settings"}
                                                            </p>

                                                            <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                Upload {node.type === "image" ? "Image" : node.type === "video" ? "Video" : "PDF Document"}

                                                                <input
                                                                    type="file"
                                                                    accept={
                                                                        node.type === "image"
                                                                            ? "image/jpeg,image/png"
                                                                            : node.type === "video"
                                                                                ? "video/mp4"
                                                                                : "application/pdf"
                                                                    }
                                                                    className={`${field} file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-emerald-700`}
                                                                    disabled={uploadingNodeId === node.id}
                                                                    onChange={(event) => {
                                                                        const file = event.target.files?.[0];

                                                                        if (file) {
                                                                            void uploadBotMedia(node.id, file);
                                                                        }

                                                                        event.target.value = "";
                                                                    }}
                                                                />
                                                            </label>

                                                            {uploadingNodeId === node.id && (
                                                                <p className="text-sm font-medium text-blue-700">
                                                                    <LoaderCircle size={15} className="mr-1 inline animate-spin" />
                                                                    Uploading media...
                                                                </p>
                                                            )}

                                                            {node.mediaUrl && (
                                                                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                                                                    <p className="break-all text-xs text-slate-500">
                                                                        {node.mediaFileName || "Uploaded Media"}
                                                                    </p>

                                                                    {node.type === "image" && (
                                                                        <img
                                                                            src={node.mediaUrl}
                                                                            alt="Uploaded image preview"
                                                                            className="max-h-64 rounded-lg object-contain"
                                                                        />
                                                                    )}

                                                                    {node.type === "video" && (
                                                                        <video
                                                                            controls
                                                                            preload="metadata"
                                                                            className="max-h-64 w-full rounded-lg bg-black"
                                                                            src={node.mediaUrl}
                                                                        />
                                                                    )}

                                                                    {node.type === "document" && (
                                                                        <a
                                                                            href={node.mediaUrl}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="text-sm font-semibold text-blue-700 underline"
                                                                        >
                                                                            View PDF Document
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}

                                                            {(node.type === "image" || node.type === "video") && (
                                                                <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                    {node.type === "image" ? "Image Caption" : "Video Caption"}

                                                                    <textarea
                                                                        className={field}
                                                                        rows={3}
                                                                        value={node.mediaCaption ?? ""}
                                                                        onChange={(event) =>
                                                                            updateNode(node.id, {
                                                                                mediaCaption: event.target.value,
                                                                            })
                                                                        }
                                                                        placeholder="Media के साथ भेजने के लिए Caption लिखें..."
                                                                    />
                                                                </label>
                                                            )}
                                                        </div>
                                                    )}
                                                    {(node.type === "buttons" || node.type === "list") && (
                                                        <div className="space-y-3">

                                                            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                                                {node.options.map((option, optionIndex) => (
                                                                    <div
                                                                        key={option.id}
                                                                        className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2"
                                                                    >
                                                                        <div className="mb-2 flex items-center gap-2">
                                                                            <input
                                                                                className={`${field} min-w-0 flex-1`}
                                                                                value={option.title}
                                                                                disabled={index === 0 && Boolean(selectedTemplateId)}
                                                                                onChange={(event) =>
                                                                                    updateOption(node.id, option.id, {
                                                                                        title: event.target.value,
                                                                                    })
                                                                                }
                                                                                placeholder="Button text"
                                                                                maxLength={node.type === "list" ? 24 : 20}
                                                                            />

                                                                            <span className="shrink-0 whitespace-nowrap text-xs text-slate-500">
                                                                                {option.title.length}/{node.type === "list" ? 24 : 20}
                                                                            </span>

                                                                            <button
                                                                                type="button"
                                                                                disabled={index === 0 && Boolean(selectedTemplateId)}
                                                                                className="shrink-0 rounded-lg p-2 text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                                                                                onClick={() => deleteOption(node.id, option.id)}
                                                                                title="Remove Option"
                                                                            >
                                                                                <Trash2 size={16} />
                                                                            </button>
                                                                        </div>

                                                                        <div className="flex min-w-0 items-center gap-2">
                                                                            <select
                                                                                className={`${field} min-w-0 flex-1`}
                                                                                value={option.nextNodeId}
                                                                                onChange={(event) =>
                                                                                    updateOption(node.id, option.id, {
                                                                                        nextNodeId: event.target.value,
                                                                                    })
                                                                                }
                                                                            >
                                                                                <option value="">Select Next Question</option>
                                                                                <option value="__END__">End / No next question</option>

                                                                                {flow.nodes
                                                                                    .filter((target) => target.id !== node.id)
                                                                                    .map((target) => (
                                                                                        <option key={target.id} value={target.id}>
                                                                                            {`Q${flow.nodes.indexOf(target) + 1} - ${target.questionName?.trim() || `Question ${flow.nodes.indexOf(target) + 1}`} - ${target.question.trim()
                                                                                                ? target.question.slice(0, 55)
                                                                                                : "Question Text यहाँ लिखें"
                                                                                                }`}
                                                                                        </option>
                                                                                    ))}
                                                                            </select>

                                                                            <button
                                                                                type="button"
                                                                                title="Add and connect a new question"
                                                                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                                                                onClick={() => addNodeForOption(node.id, option.id)}
                                                                            >
                                                                                <Plus size={18} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                </>
                                            )}


                                        </div>
                                    ))}


                                    {followUpModalNodeId && (
                                        (() => {
                                            const followUpNode = flow.nodes.find(
                                                (item) => item.id === followUpModalNodeId
                                            );

                                            if (!followUpNode) return null;

                                            return (
                                                <div
                                                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                                                    onClick={() => setFollowUpModalNodeId(null)}
                                                >
                                                    <div
                                                        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                                                        onClick={(event) => event.stopPropagation()}
                                                    >
                                                        <div className="flex items-center justify-between border-b border-slate-200 p-4">
                                                            <div>
                                                                <h3 className="font-bold text-slate-900">
                                                                    Follow-up Settings
                                                                </h3>
                                                                <p className="text-xs text-slate-500">
                                                                    Question {flow.nodes.findIndex(
                                                                        (item) => item.id === followUpNode.id
                                                                    ) + 1}
                                                                </p>
                                                            </div>

                                                            <button
                                                                type="button"
                                                                className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100"
                                                                onClick={() => setFollowUpModalNodeId(null)}
                                                            >
                                                                ✕ Close
                                                            </button>
                                                        </div>

                                                        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">


                                                            <div className="space-y-4">
                                                                <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                    Follow-up कब भेजना है? (Minutes)
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        max="43200"
                                                                        className={field}
                                                                        value={followUpNode.followUpMinutes ?? 60}
                                                                        onChange={(event) =>
                                                                            updateNode(followUpNode.id, {
                                                                                followUpMinutes: Math.max(
                                                                                    1,
                                                                                    Number(event.target.value) || 1
                                                                                ),
                                                                            })
                                                                        }
                                                                    />
                                                                </label>

                                                                <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                    Follow-up Message *
                                                                    <textarea
                                                                        rows={3}
                                                                        className={field}
                                                                        value={followUpNode.followUpMessage ?? ""}
                                                                        onChange={(event) =>
                                                                            updateNode(followUpNode.id, {
                                                                                followUpMessage: event.target.value,
                                                                            })
                                                                        }
                                                                        placeholder="अपना Follow-up संदेश लिखें..."
                                                                    />
                                                                </label>

                                                                <p className="text-xs text-slate-500">
                                                                    उदाहरण: 60 मिनट = 1 घंटा। Follow-up तभी भेजा जाएगा जब Form Submit नहीं हुआ हो।
                                                                </p>

                                                                <label className="block space-y-1.5 text-sm font-medium text-slate-700">
                                                                    Follow-up Reply Type
                                                                    <select
                                                                        className={field}
                                                                        value={followUpNode.followUpType ?? "buttons"}
                                                                        onChange={(event) =>
                                                                            updateNode(followUpNode.id, {
                                                                                followUpType: event.target.value as "buttons" | "list" | "text",
                                                                            })
                                                                        }
                                                                    >
                                                                        <option value="text">Normal Text</option>
                                                                        <option value="buttons">Reply Buttons (max 3)</option>
                                                                        <option value="list">List Message (max 10)</option>
                                                                    </select>
                                                                </label>

                                                                {(followUpNode.followUpType ?? "buttons") !== "text" && (
                                                                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                                                                        <div className="text-sm font-semibold text-slate-700">
                                                                            Follow-up Reply Options
                                                                        </div>

                                                                        {(followUpNode.followUpOptions ?? []).map((option, optionIndex) => (
                                                                            <div
                                                                                key={option.id}
                                                                                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_1fr_1.5fr_auto]"
                                                                            >
                                                                                <div className="space-y-1">
                                                                                    <input
                                                                                        className={field}
                                                                                        value={option.title}
                                                                                        placeholder={
                                                                                            followUpNode.followUpType === "list"
                                                                                                ? "List title (max 24 characters)"
                                                                                                : "Button title (max 20 characters)"
                                                                                        }
                                                                                        maxLength={followUpNode.followUpType === "list" ? 24 : 20}
                                                                                        onChange={(event) => {
                                                                                            const options = [...(followUpNode.followUpOptions ?? [])];
                                                                                            options[optionIndex] = {
                                                                                                ...options[optionIndex],
                                                                                                title: event.target.value,
                                                                                            };
                                                                                            updateNode(followUpNode.id, {
                                                                                                followUpOptions: options,
                                                                                            });
                                                                                        }}
                                                                                    />
                                                                                    <p className="text-right text-xs text-slate-500">
                                                                                        {option.title.length}/{followUpNode.followUpType === "list" ? 24 : 20} characters
                                                                                    </p>
                                                                                </div>

                                                                                <input
                                                                                    className={field}
                                                                                    value={option.id}
                                                                                    placeholder="Option ID"
                                                                                    onChange={(event) => {
                                                                                        const options = [...(followUpNode.followUpOptions ?? [])];
                                                                                        options[optionIndex] = {
                                                                                            ...options[optionIndex],
                                                                                            id: event.target.value,
                                                                                        };
                                                                                        updateNode(followUpNode.id, {
                                                                                            followUpOptions: options,
                                                                                        });
                                                                                    }}
                                                                                />

                                                                                <select
                                                                                    className={field}
                                                                                    value={option.nextNodeId ?? ""}
                                                                                    onChange={(event) => {
                                                                                        const options = [...(followUpNode.followUpOptions ?? [])];
                                                                                        options[optionIndex] = {
                                                                                            ...options[optionIndex],
                                                                                            nextNodeId: event.target.value,
                                                                                        };
                                                                                        updateNode(followUpNode.id, {
                                                                                            followUpOptions: options,
                                                                                        });
                                                                                    }}
                                                                                >
                                                                                    <option value="">End / No next question</option>
                                                                                    {flow.nodes
                                                                                        .filter((target) => target.id !== followUpNode.id)
                                                                                        .map((target) => (
                                                                                            <option key={target.id} value={target.id}>
                                                                                                {target.question.trim()
                                                                                                    ? target.question.slice(0, 55)
                                                                                                    : `Question ${flow.nodes.indexOf(target) + 1}`}
                                                                                            </option>
                                                                                        ))}
                                                                                </select>

                                                                                <button
                                                                                    type="button"
                                                                                    className="rounded-md border border-red-200 px-3 py-2 text-sm text-red-600"
                                                                                    onClick={() =>
                                                                                        updateNode(followUpNode.id, {
                                                                                            followUpOptions: (followUpNode.followUpOptions ?? []).filter(
                                                                                                (_, index) => index !== optionIndex
                                                                                            ),
                                                                                        })
                                                                                    }
                                                                                >
                                                                                    हटाएँ
                                                                                </button>
                                                                            </div>
                                                                        ))}

                                                                        <button
                                                                            type="button"
                                                                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                                                                            disabled={(followUpNode.followUpOptions ?? []).length >= (
                                                                                followUpNode.followUpType === "list" ? 10 : 3
                                                                            )}
                                                                            onClick={() =>
                                                                                updateNode(followUpNode.id, {
                                                                                    followUpOptions: [
                                                                                        ...(followUpNode.followUpOptions ?? []),
                                                                                        {
                                                                                            id: makeId(),
                                                                                            title: "",
                                                                                            nextNodeId: "",
                                                                                        },
                                                                                    ],
                                                                                })
                                                                            }
                                                                        >
                                                                            + Add Follow-up Option
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="flex justify-end border-t border-slate-200 p-4">
                                                            <button
                                                                type="button"
                                                                className={primary}
                                                                onClick={() => {
                                                                    updateNode(followUpNode.id, { followUpEnabled: true });
                                                                    setFollowUpModalNodeId(null);
                                                                }}
                                                            >
                                                                Done
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })())}
                                    <button
                                        className={`${secondary} w-full border-dashed py-3`}
                                        onClick={addNode}
                                    >
                                        <Plus size={17} /> Add Next Question
                                    </button>
                                </div>
                            ) : (
                                <div className="overflow-x-auto bg-slate-50 p-5">
                                    <div className="mx-auto flex min-w-[300px] max-w-2xl flex-col items-center gap-3">
                                        {flow.nodes.map((node, index) => (
                                            <div key={node.id} className="w-full">
                                                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                                                    <div className="mb-2 flex items-center justify-between gap-2">
                                                        <span className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                                                            <MessageSquare size={15} />
                                                            QUESTION {index + 1}
                                                        </span>
                                                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600">
                                                            {node.type}
                                                        </span>
                                                    </div>
                                                    <p className="font-semibold text-slate-900">
                                                        {node.question || "Question text यहाँ लिखें"}
                                                    </p>

                                                    {(node.type === "buttons" || node.type === "list") && (
                                                        <div className="space-y-2">
                                                            <div className="flex items-center justify-between">
                                                                <p className="text-sm font-semibold text-slate-800">
                                                                    Reply Options
                                                                </p>

                                                                <button
                                                                    type="button"
                                                                    className={secondary}
                                                                    onClick={() => addOption(node.id)}
                                                                    disabled={
                                                                        (index === 0 && Boolean(selectedTemplateId)) ||
                                                                        (node.type === "buttons" && node.options.length >= 3)
                                                                    }
                                                                >
                                                                    <Plus size={15} /> Add Option
                                                                </button>
                                                            </div>

                                                            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                                                                {node.options.map((option) => (
                                                                    <div
                                                                        key={option.id}
                                                                        className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2"
                                                                    >
                                                                        <div className="flex items-center gap-2">
                                                                            <input
                                                                                className={`${field} min-w-0 flex-1`}
                                                                                value={option.title}
                                                                                disabled={index === 0 && Boolean(selectedTemplateId)}

                                                                                onChange={(event) =>
                                                                                    updateOption(node.id, option.id, {
                                                                                        title: event.target.value,
                                                                                    })
                                                                                }
                                                                                placeholder="Button text"
                                                                                maxLength={node.type === "list" ? 24 : 20}
                                                                            />

                                                                            <span className="shrink-0 text-xs text-slate-500">
                                                                                {option.title.length}/{node.type === "list" ? 24 : 20}
                                                                            </span>

                                                                            <button
                                                                                type="button"
                                                                                disabled={index === 0 && Boolean(selectedTemplateId)}
                                                                                className="shrink-0 rounded-lg p-1.5 text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                                                                                onClick={() => deleteOption(node.id, option.id)}
                                                                                title="Remove Option"
                                                                            >
                                                                                <Trash2 size={16} />
                                                                            </button>
                                                                        </div>

                                                                        <select
                                                                            className={`${field} mt-2`}
                                                                            value={option.nextNodeId}
                                                                            onChange={(event) =>
                                                                                updateOption(node.id, option.id, {
                                                                                    nextNodeId: event.target.value,
                                                                                })
                                                                            }
                                                                        >
                                                                            <option value="">Select Next Question</option>
                                                                            <option value="__END__">End / No next question</option>

                                                                            {flow.nodes
                                                                                .filter((target) => target.id !== node.id)
                                                                                .map((target) => (
                                                                                    <option key={target.id} value={target.id}>
                                                                                        {target.question.trim()
                                                                                            ? target.question.slice(0, 55)
                                                                                            : `Question ${flow.nodes.indexOf(target) + 1}`}
                                                                                    </option>
                                                                                ))}
                                                                        </select>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                    {node.type === "url_button" && (
                                                        <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3">
                                                            <p className="mb-2 text-xs font-semibold text-slate-600">
                                                                URL BUTTON PREVIEW
                                                            </p>

                                                            <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-sm font-semibold text-blue-700">
                                                                <span>
                                                                    {node.urlButtonText || "Visit Website"}
                                                                </span>
                                                                <span aria-hidden="true">↗</span>
                                                            </div>

                                                            <p className="mt-2 break-all text-xs text-slate-600">
                                                                {node.urlButtonUrl || "https://example.com/"}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>

                                                {index < flow.nodes.length - 1 && (
                                                    <div className="flex justify-center py-2 text-slate-400">
                                                        <ArrowDown size={20} />
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                                            <GitBranch size={15} />
                                            Connections बदलने के लिए Form Builder का उपयोग करें।
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>

                        {notice && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                                {notice}
                            </div>
                        )}

                        <div className="sticky bottom-3 flex flex-wrap justify-end gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
                            <button
                                className={secondary}
                                onClick={() => setView("templates")}
                            >
                                Cancel
                            </button>
                            <button
                                className={primary}
                                disabled={saving}
                                onClick={() => void saveBot()}
                            >
                                {saving ? (
                                    <LoaderCircle className="animate-spin" size={17} />
                                ) : (
                                    <Check size={17} />
                                )}
                                {saving ? "Saving..." : "Save Bot Template"}
                            </button>
                        </div>
                    </div>
                )
                }
            </div >
        </div >
    );
}
