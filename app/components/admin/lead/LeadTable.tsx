
"use client";

import { useState, useEffect, useRef } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { supabase } from "@/lib/supabaseClient";
function getDepartmentGroup(value: any): string {
  let departments: string[] = [];

  if (Array.isArray(value)) {
    departments = value.map(String);
  } else if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      departments = Array.isArray(parsed)
        ? parsed.map(String)
        : [value];
    } catch {
      departments = [value];
    }
  }

  const normalized = departments.map((item) =>
    item.trim().toLowerCase()
  );

  const hasEnglish = normalized.includes("english");
  const hasComputer = normalized.includes("computer");

  if (hasEnglish && hasComputer) return "Both";
  if (hasEnglish) return "English";
  if (hasComputer) return "Computer";

  return "Blank";
}
export default function LeadTable({
  leads,
  metaLeads,
  receipts,
  setLeadCount
}: {
  leads: any[];
  metaLeads: any[];
  receipts: any[];
  setLeadCount?: (n: number) => void;
}) {

  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<

    "all" | "leads" | "meta_leads"
  >("all");
  const [metaFilters, setMetaFilters] = useState({
    campaign: "",
    adSet: "",
    ad: "",
    form: "",
    platform: "",
    age: "",
    education: "",
    englishLevel: "",
    demoTime: "",
    zoom: "",
    leadSource: "",
    communityClicked: ""
  });
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [excludeEnquiryDate, setExcludeEnquiryDate] = useState(false);
  const [showColumns, setShowColumns] = useState(false);

  const [sortField, setSortField] = useState("enquiry_date");
  const [sortOrder, setSortOrder] = useState("desc");

  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [fromPage, setFromPage] = useState("1");
  const [toPage, setToPage] = useState("1");
  // WhatsApp Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const lastSelectedIndexRef = useRef<number | null>(null);

  const [columns, setColumns] = useState({
    branch: true,
    date: true,
    name: true,
    mobile: true,
    department: true,
    course: true,
    receipt: true,
    actions: true
  });

  const [filters, setFilters] = useState({
    department: "",
    course: "",
    branch: ""
  });

  const [branchList, setBranchList] = useState<any[]>([]);
  // WHATSAPP BOT / TEMPLATE REPLY FILTER
  const [botTemplates, setBotTemplates] = useState<any[]>([]);
  const [whatsappTemplates, setWhatsappTemplates] = useState<any[]>([]);

  const [selectedBotId, setSelectedBotId] = useState("");
  const [selectedQuestionId, setSelectedQuestionId] = useState("");
  const [selectedButtonId, setSelectedButtonId] = useState("");
  const [replyDropdownOpen, setReplyDropdownOpen] = useState(false);
  // CLOSE REPLY DROPDOWN ON OUTSIDE CLICK
  useEffect(() => {
    if (!replyDropdownOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;

      if (!target.closest(".reply-filter-dropdown")) {
        setReplyDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [replyDropdownOpen]);
  const [replyRules, setReplyRules] = useState<
    {
      id: number;
      label: string;
      mode: "include" | "exclude";
      phones: string[];
    }[]
  >([]);
  const [replyFilterApplied, setReplyFilterApplied] = useState(false);
  const [replyFilterMode, setReplyFilterMode] = useState<"include" | "exclude">("exclude");
  const [replyFilterLoading, setReplyFilterLoading] = useState(false);

  // SELECTED SOURCE
  const selectedSourceType = selectedBotId.startsWith("template:")
    ? "template"
    : selectedBotId.startsWith("bot:")
      ? "bot"
      : "";

  const selectedBot = botTemplates.find(
    (bot) => `bot:${bot.id}` === selectedBotId
  );

  const selectedTemplate = whatsappTemplates.find(
    (template) => `template:${template.id}` === selectedBotId
  );

  // BOT QUESTIONS
  const botNodes = selectedBot?.flow?.nodes || [];

  const botQuestionOptions = botNodes.filter(
    (node: any) =>
      ["buttons", "list"].includes(node.type) &&
      Array.isArray(node.options) &&
      node.options.length > 0
  );

  // TEMPLATE BODY QUESTION
  const templateBody = selectedTemplate?.components?.find(
    (component: any) => component.type === "BODY"
  )?.text || "";

  const templateQuestionOptions = selectedTemplate
    ? [
      {
        id: "template-body",
        questionName: "Template Body",
        question: templateBody
      }
    ]
    : [];

  const questionOptions =
    selectedSourceType === "template"
      ? templateQuestionOptions
      : botQuestionOptions;

  // SELECTED QUESTION
  const selectedQuestion =
    selectedSourceType === "template"
      ? selectedQuestionId === "template-body"
        ? { id: "template-body" }
        : null
      : botNodes.find(
        (node: any) => node.id === selectedQuestionId
      );

  // BUTTON OPTIONS
  const botButtonOptions = selectedQuestion?.options || [];

  const templateButtonOptions =
    selectedTemplate?.components
      ?.filter((component: any) => component.type === "BUTTONS")
      .flatMap((component: any) =>
        (component.buttons || [])
          .filter((button: any) => button.type === "QUICK_REPLY")
          .map((button: any) => ({
            id: button.text,
            title: button.text
          }))
      ) || [];

  const buttonOptions =
    selectedSourceType === "template"
      ? templateButtonOptions
      : botButtonOptions;

  // LOAD BOTS AND WHATSAPP TEMPLATES
  useEffect(() => {
    const loadReplyFilterOptions = async () => {
      const [botsResult, templatesResult] = await Promise.all([
        supabase
          .from("whatsapp_bot_templates")
          .select("id, name, flow, source_template_id")
          .order("name"),

        supabase
          .from("whatsapp_templates")
          .select("id, template_name, status, components")
          .order("template_name")
      ]);

      if (botsResult.error) {
        console.error("Bot templates loading error:", botsResult.error);
      } else {
        setBotTemplates(botsResult.data || []);
      }

      if (templatesResult.error) {
        console.error(
          "WhatsApp templates loading error:",
          templatesResult.error
        );
      } else {
        setWhatsappTemplates(templatesResult.data || []);
      }
    };

    loadReplyFilterOptions();
  }, []);
  /* RESET PAGE */

  useEffect(() => {
    setPage(1);
  }, [search, filters, fromDate, toDate, sourceFilter, metaFilters]);

  /* LOAD BRANCHES */

  useEffect(() => {

    const loadBranches = async () => {

      const { data } = await supabase
        .from("branches")
        .select("id,name")
        .eq("status", "Active");

      if (data) {
        setBranchList(data);
      }

    };

    loadBranches();

  }, []);

  /* RECEIPT MAP */

  const receiptMap: any = {};

  receipts?.forEach((r: any) => {

    const name = r.student_name?.trim().toLowerCase();

    if (!receiptMap[name]) {
      receiptMap[name] = 0;
    }

    receiptMap[name] += Number(r.amount || 0);

  });

  /* COMBINED ONLINE + META LEADS */

  const onlineLeads = Array.from(
    new Map(leads.map((lead) => [lead.id, lead])).values()
  ).map((lead) => ({
    ...lead,
    id: `online:${lead.id}`,
    originalId: lead.id,
    source: "leads" as const,
  }));

  const combinedMetaLeads = Array.from(
    new Map(metaLeads.map((lead) => [lead.id, lead])).values()
  ).map((lead) => ({
    ...lead,
    id: `meta:${lead.id}`,
    originalId: lead.id,
    source: "meta_leads" as const,
    student_name: lead.full_name || "",
    mobile_number: lead.whatsapp_number || "",
    enquiry_date: lead.created_time
      ? String(lead.created_time).slice(0, 10)
      : "",
    course: lead.form_name || lead.campaign_name || "Meta Lead",
  }));

  const uniqueLeads = [...onlineLeads, ...combinedMetaLeads];

  /* SOURCE FILTER + SEARCH */

  let filtered = uniqueLeads.filter((lead) => {
    if (sourceFilter !== "all" && lead.source !== sourceFilter) {
      return false;
    }

    const term = search.trim().toLowerCase();

    if (!term) return true;

    const name = String(lead.student_name || "").toLowerCase();
    const mobile = String(lead.mobile_number || "");
    const metaLeadId = String(lead.meta_lead_id || "").toLowerCase();

    return (
      name.includes(term) ||
      mobile.includes(term) ||
      metaLeadId.includes(term)
    );
  });

  /* FILTERS */
  /* DATE RANGE FILTER */

  if (fromDate || toDate) {
    filtered = filtered.filter((lead) => {
      const enquiryDate = lead.enquiry_date || "";

      const isInDateRange =
        enquiryDate &&
        (!fromDate || enquiryDate >= fromDate) &&
        (!toDate || enquiryDate <= toDate);

      return excludeEnquiryDate
        ? !isInDateRange
        : Boolean(isInDateRange);
    });
  }
  // EXCLUDE LEADS WITH ENQUIRY DATE

  if (filters.department) {
    filtered = filtered.filter(
      (lead) =>
        lead.source !== "leads" ||
        getDepartmentGroup(lead.department) === filters.department
    );
  }

  if (filters.course) {
    filtered = filtered.filter(
      (lead) =>
        lead.source !== "leads" ||
        lead.course === filters.course
    );
  }

  if (filters.branch) {
    filtered = filtered.filter(
      (lead) =>
        lead.source !== "leads" ||
        lead.branch_id === filters.branch
    );
  }
  const hasActiveMetaFilters = Object.values(metaFilters).some(
    (value) => Boolean(value)
  );
  /* META-SPECIFIC FILTERS */

  const normalizeMetaValue = (value: any) =>
    String(value || "")
      .normalize("NFC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/_/g, " ")
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  filtered = filtered.filter((lead) => {
    if (lead.source !== "meta_leads") {
      return sourceFilter === "leads" || !hasActiveMetaFilters;
    }

    const checks = [
      [metaFilters.campaign, lead.campaign_name],
      [metaFilters.adSet, lead.ad_set_name],
      [metaFilters.ad, lead.ad_name],
      [metaFilters.form, lead.form_name],
      [metaFilters.platform, lead.platform],
      [metaFilters.age, lead.age],
      [metaFilters.education, lead.education],
      [metaFilters.englishLevel, lead.english_level],
      [metaFilters.zoom, lead.knows_zoom],
      [metaFilters.leadSource, lead.lead_source]
    ];

    for (const [selected, actual] of checks) {
      if (
        selected &&
        normalizeMetaValue(selected) !== normalizeMetaValue(actual)
      ) {
        return false;
      }
    }

    if (metaFilters.demoTime) {
      const selectedTimes = metaFilters.demoTime.split(",");
      const actualTime = normalizeMetaValue(lead.demo_class_time);

      if (!selectedTimes.includes(actualTime)) {
        return false;
      }
    }

    if (metaFilters.communityClicked) {
      const clicked =
        lead.community_button_clicked === true ? "true" : "false";

      if (clicked !== metaFilters.communityClicked) {
        return false;
      }
    }

    return true;
  });
  /* META FILTER DROPDOWN OPTIONS */

  const getMetaOptions = (field: string, source = metaLeads) => {
    return Array.from(
      new Set(
        source
          .map((lead: any) => normalizeMetaValue(lead[field]))
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, "hi"));
  };

  const campaignOptions = getMetaOptions("campaign_name");

  const adSetOptions = getMetaOptions(
    "ad_set_name",
    metaFilters.campaign
      ? metaLeads.filter(
        (lead: any) =>
          normalizeMetaValue(lead.campaign_name) ===
          normalizeMetaValue(metaFilters.campaign)
      )
      : metaLeads
  );

  const adOptions = getMetaOptions(
    "ad_name",
    metaLeads.filter((lead: any) => {
      const campaignMatch =
        !metaFilters.campaign ||
        normalizeMetaValue(lead.campaign_name) ===
        normalizeMetaValue(metaFilters.campaign);

      const adSetMatch =
        !metaFilters.adSet ||
        normalizeMetaValue(lead.ad_set_name) ===
        normalizeMetaValue(metaFilters.adSet);

      return campaignMatch && adSetMatch;
    })
  );

  const formOptions = getMetaOptions("form_name");
  const platformOptions = getMetaOptions("platform");
  const ageOptions = getMetaOptions("age");

  const educationOptions = getMetaOptions("education").filter(
    (value) => !/\bschool\b/i.test(value)
  );

  const englishLevelOptions = getMetaOptions("english_level");
  const demoTimeOptions = getMetaOptions("demo_class_time");
  const zoomOptions = getMetaOptions("knows_zoom");
  /* WHATSAPP BOT REPLY FILTER */

  if (replyFilterApplied && replyRules.length > 0) {
    const includeRules = replyRules.filter((rule) => rule.mode === "include");
    const excludeRules = replyRules.filter((rule) => rule.mode === "exclude");

    filtered = filtered.filter((lead) => {
      const digits = String(lead.mobile_number || "").replace(/\D/g, "");
      const phone = digits.slice(-10);

      const matchesInclude =
        includeRules.length === 0 ||
        includeRules.some((rule) => rule.phones.includes(phone));

      const matchesExclude = excludeRules.some((rule) =>
        rule.phones.includes(phone)
      );

      return phone.length === 10 && matchesInclude && !matchesExclude;
    });
  }

  /* SORT */

  filtered = filtered.sort((a, b) => {

    let v1 = a[sortField];
    let v2 = b[sortField];

    if (sortField === "created_at" || sortField === "enquiry_date") {
      v1 = new Date(v1).getTime();
      v2 = new Date(v2).getTime();
    }

    if (v1 < v2) return sortOrder === "asc" ? -1 : 1;
    if (v1 > v2) return sortOrder === "asc" ? 1 : -1;

    return 0;

  });

  /* UPDATE COUNT */

  useEffect(() => {
    setLeadCount?.(filtered.length);
  }, [
    search,
    filters,
    sortField,
    sortOrder,
    leads,
    metaLeads,
    fromDate,
    toDate,
    sourceFilter,
    metaFilters
  ]);

  /* PAGINATION */

  const totalPages = Math.ceil(filtered.length / pageSize);

  const paginated = filtered.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  /* SORT */

  const toggleSort = (field: string) => {

    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }

  };

  const arrow = (field: string) => {
    if (sortField !== field) return "";
    return sortOrder === "asc" ? " ▲" : " ▼";
  };

  /* WHATSAPP PHONE VALIDATION */

  const normalizeWhatsAppPhone = (value: string) => {

    let digits = String(value || "").replace(/\D/g, "");

    if (digits.length === 10) {
      digits = `91${digits}`;
    }

    if (digits.length !== 12 || !digits.startsWith("91")) {
      return "";
    }

    const mobile = digits.slice(2);

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return "";
    }

    return digits;

  };

  /* LEAD SELECTION */

  const handleLeadSelection = (
    leadId: string,
    index: number,
    event: ReactMouseEvent<HTMLInputElement>
  ) => {

    const lastIndex = lastSelectedIndexRef.current;

    if (event.shiftKey && lastIndex !== null) {

      const start = Math.min(lastIndex, index);
      const end = Math.max(lastIndex, index);

      const rangeIds = paginated
        .slice(start, end + 1)
        .map((lead) => lead.id);

      setSelectedIds((current) =>
        Array.from(new Set([...current, ...rangeIds]))
      );

      lastSelectedIndexRef.current = index;

      return;
    }

    setSelectedIds((current) =>
      current.includes(leadId)
        ? current.filter((id) => id !== leadId)
        : [...current, leadId]
    );

    lastSelectedIndexRef.current = index;

  };



  /* SELECT / DESELECT ALL FILTERED LEADS */

  const allFilteredLeadsSelected =
    filtered.length > 0 &&
    filtered.every((lead) => selectedIds.includes(lead.id));

  const handleSelectAll = (checked: boolean) => {
    const filteredIds = filtered.map((lead) => lead.id);

    if (checked) {
      setSelectedIds((current) =>
        Array.from(new Set([...current, ...filteredIds]))
      );
    } else {
      setSelectedIds((current) =>
        current.filter((id) => !filteredIds.includes(id))
      );

      lastSelectedIndexRef.current = null;
    }
  };
  /* SELECT CONTACTS BY PAGE RANGE */

  const handleSelectPageRange = () => {
    const start = Math.max(1, Number(fromPage) || 1);
    const end = Math.min(totalPages, Number(toPage) || 1);

    if (start > totalPages || start > end) {
      alert(`Please select a valid page range (1-${totalPages}).`);
      return;
    }

    const startIndex = (start - 1) * pageSize;
    const endIndex = Math.min(end * pageSize, filtered.length);

    const rangeIds = filtered
      .slice(startIndex, endIndex)
      .map((lead) => lead.id);

    setSelectedIds((current) =>
      Array.from(new Set([...current, ...rangeIds]))
    );

    alert(`${rangeIds.length} contacts selected.`);
  };

  /* SEND SELECTED LEADS TO WHATSAPP */

  const handleSendSelectedLeads = () => {
    if (selectedIds.length === 0) {
      alert("Pehle kam se kam ek Lead select karein.");
      return;
    }

    const selectedLeads = uniqueLeads
      .filter((lead) => selectedIds.includes(lead.id))
      .map((lead) => ({
        id: String(lead.originalId),
        name: lead.student_name || "Name not available",
        phone: String(lead.mobile_number || ""),
        source: lead.source
      }));

    if (selectedLeads.length === 0) {
      alert("Selected Leads mein valid WhatsApp number nahi mila.");
      return;
    }

    try {
      sessionStorage.setItem(
        "ec_unified_lead_selected_leads",
        JSON.stringify(selectedLeads)
      );

      window.location.href =
        "/admin/whatsapp?source=combined&from=lead-management";
    } catch {
      alert("Selected Leads save nahi ho sake. Dobara try karein.");
    }
  };
  /* APPLY WHATSAPP BOT / TEMPLATE REPLY FILTER */

  const handleApplyReplyFilter = async () => {
    if (!selectedBotId || !selectedQuestionId || !selectedButtonId) {
      alert("Please select Bot / Template, Question and Button Reply.");
      return;
    }

    setReplyFilterLoading(true);

    try {
      const phoneSet = new Set<string>();
      const batchSize = 1000;

      // BOT REPLY FILTER
      if (selectedSourceType === "bot") {
        let start = 0;

        while (true) {
          const { data, error } = await supabase
            .from("whatsapp_inbound_messages")
            .select("phone_number")
            .eq("interactive_reply_id", selectedButtonId)
            .range(start, start + batchSize - 1);

          if (error) throw error;

          const rows = data || [];

          rows.forEach((item: any) => {
            const digits = String(item.phone_number || "").replace(/\D/g, "");
            const phone = digits.slice(-10);

            if (phone.length === 10) {
              phoneSet.add(phone);
            }
          });

          if (rows.length < batchSize) break;
          start += batchSize;
        }
      }

      // WHATSAPP TEMPLATE REPLY FILTER
      else if (selectedSourceType === "template") {
        if (!selectedTemplate) {
          throw new Error("Selected WhatsApp template not found.");
        }

        // NORMALIZE BUTTON TEXT
        const normalizeButtonText = (value: string) =>
          String(value || "")
            .replace(/हॉं/g, "हाँ")
            .replace(/हां/g, "हाँ")
            .replace(/\s+/g, "")
            .replace(/[.,!?।]/g, "")
            .trim();

        const selectedReplyText = normalizeButtonText(selectedButtonId);

        // LOAD INBOUND BUTTON REPLIES
        const inboundRows: any[] = [];
        let start = 0;

        while (true) {
          const { data, error } = await supabase
            .from("whatsapp_inbound_messages")
            .select("phone_number, received_at, message_text, message_type")
            .eq("message_type", "button")
            .order("received_at", { ascending: true })
            .range(start, start + batchSize - 1);

          if (error) throw error;

          const rows = data || [];

          inboundRows.push(
            ...rows.filter((reply: any) =>
              selectedButtonId === "ALL"
                ? true
                : normalizeButtonText(reply.message_text) === selectedReplyText
            )
          );

          if (rows.length < batchSize) break;
          start += batchSize;
        }

        // UNIQUE PHONE NUMBERS
        const phoneNumbers = Array.from(
          new Set(
            inboundRows
              .map((reply: any) => String(reply.phone_number || "").trim())
              .filter(Boolean)
          )
        );

        // FIND CONTACT IDs USING PHONE NUMBER
        const contactMap = new Map<string, string>();

        for (let i = 0; i < phoneNumbers.length; i += 100) {
          const phoneChunk = phoneNumbers.slice(i, i + 100);

          const { data, error } = await supabase
            .from("whatsapp_contacts")
            .select("id, phone_number")
            .in("phone_number", phoneChunk);

          if (error) throw error;

          (data || []).forEach((contact: any) => {
            const digits = String(contact.phone_number || "").replace(/\D/g, "");
            const phone = digits.slice(-10);

            if (phone.length === 10) {
              contactMap.set(phone, contact.id);
            }
          });
        }

        // UNIQUE CONTACT IDs
        const contactIds = Array.from(new Set(
          inboundRows
            .map((reply: any) => {
              const digits = String(reply.phone_number || "").replace(/\D/g, "");
              return contactMap.get(digits.slice(-10));
            })
            .filter(Boolean)
        ));

        // LOAD OUTBOUND TEMPLATE LOGS USING contact_id
        const templateLogs: any[] = [];

        for (let i = 0; i < contactIds.length; i += 100) {
          const contactChunk = contactIds.slice(i, i + 100);
          let logStart = 0;

          while (true) {
            const { data, error } = await supabase
              .from("whatsapp_message_logs")
              .select("contact_id, message_text, event_at")
              .eq("direction", "outbound")
              .eq("message_type", "template")
              .in("contact_id", contactChunk)
              .order("event_at", { ascending: true })
              .range(logStart, logStart + batchSize - 1);

            if (error) throw error;

            const rows = data || [];
            templateLogs.push(...rows);

            if (rows.length < batchSize) break;
            logStart += batchSize;
          }
        }

        // GROUP TEMPLATE LOGS BY CONTACT
        const logsByContact = new Map<string, any[]>();

        templateLogs.forEach((log: any) => {
          if (!logsByContact.has(log.contact_id)) {
            logsByContact.set(log.contact_id, []);
          }

          logsByContact.get(log.contact_id)!.push(log);
        });

        // MATCH CUSTOMER REPLY WITH LATEST TEMPLATE SENT BEFORE REPLY
        inboundRows.forEach((reply: any) => {
          const digits = String(reply.phone_number || "").replace(/\D/g, "");
          const phone = digits.slice(-10);
          const contactId = contactMap.get(phone);

          if (!contactId) return;

          const replyTime = new Date(reply.received_at).getTime();

          if (!Number.isFinite(replyTime)) return;

          const logs = logsByContact.get(contactId) || [];

          let latestLog: any = null;

          logs.forEach((log: any) => {
            const sentTime = new Date(log.event_at).getTime();

            if (
              Number.isFinite(sentTime) &&
              sentTime <= replyTime &&
              (!latestLog ||
                sentTime > new Date(latestLog.event_at).getTime())
            ) {
              latestLog = log;
            }
          });

          if (!latestLog) return;

          const match = String(latestLog.message_text || "").match(
            /\[Template:\s*([^\]]+)\]/
          );

          const sentTemplateName = match?.[1]?.trim();

          if (sentTemplateName !== selectedTemplate.template_name) {
            return;
          }

          if (phone.length === 10) {
            phoneSet.add(phone);
          }
        });
      }

      const ruleLabel = `${selectedTemplate?.template_name || selectedBot?.name || "WhatsApp"
        } → ${selectedButtonId === "ALL" ? "All Replies" : selectedButtonId
        }`;

      setReplyRules((current) => [
        ...current,
        {
          id: Date.now(),
          label: ruleLabel,
          mode: replyFilterMode,
          phones: Array.from(phoneSet),
        },
      ]);

      setReplyFilterApplied(true);
      setPage(1);
      setSelectedIds([]);
      lastSelectedIndexRef.current = null;

      setSelectedBotId("");
      setSelectedQuestionId("");
      setSelectedButtonId("");
      setReplyFilterMode("exclude");
    } catch (error) {
      console.error("Bot / Template reply filter error:", error);
      alert("Reply filter apply nahi ho paya. Please try again.");
    } finally {
      setReplyFilterLoading(false);
    }
  };
  /* ACTIONS */

  const handleEdit = (lead: any) => {
    alert("Edit Lead: " + lead.student_name);
  };

  const handleDelete = (lead: any) => {
    if (confirm("Delete lead?")) {
      alert("Lead deleted: " + lead.student_name);
    }
  };

  return (

    <div className="w-full space-y-3">

      {/* HEADER */}

      <div className="flex flex-wrap justify-between items-center gap-3">

        <h1 className="text-lg font-semibold text-gray-800">
          Leads <span className="text-gray-400">({filtered.length})</span>
        </h1>

        <div className="flex flex-wrap gap-2 items-center relative">
          <label className="flex items-center gap-1.5 text-sm text-gray-700 whitespace-nowrap">
            <input
              type="checkbox"
              checked={excludeEnquiryDate}
              onChange={(e) => {
                setExcludeEnquiryDate(e.target.checked);
                setSelectedIds([]);
              }}
              className="h-4 w-4"
            />
            Exclude Date Filled
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="From Date"
            className="px-2 py-1.5 border rounded-md text-sm"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="To Date"
            min={fromDate || undefined}
            className="px-2 py-1.5 border rounded-md text-sm"
          />

          {(fromDate || toDate) && (
            <button
              onClick={() => {
                setFromDate("");
                setToDate("");
              }}
              className="px-2 py-1.5 border rounded-md text-sm text-red-600"
            >
              Clear
            </button>
          )}
          <span className="text-xs text-gray-600">
            Selected: {selectedIds.length}
          </span>

          <button
            onClick={handleSendSelectedLeads}
            disabled={selectedIds.length === 0}
            className="px-3 py-1.5 rounded-md text-sm bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send Msg ({selectedIds.length})
          </button>
          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(
                e.target.value as "all" | "leads" | "meta_leads"
              );
              setSelectedIds([]);
              setPage(1);
            }}
            className="px-3 py-1.5 border rounded-md text-sm bg-white"
          >
            <option value="all">All Leads</option>
            <option value="leads">Online Leads</option>
            <option value="meta_leads">Meta Leads</option>
          </select>
          <input
            type="text"
            placeholder="Search name or mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            onClick={() => setShowColumns(!showColumns)}
            className="px-3 py-1.5 border rounded-md text-sm bg-gray-50 hover:bg-gray-100"
          >
            Columns
          </button>

          {showColumns && (

            <div className="absolute right-0 top-9 bg-white border shadow-lg rounded-md p-3 z-20 text-sm">

              {Object.keys(columns).map((c) => {

                const key = c as keyof typeof columns;

                return (

                  <label key={c} className="flex gap-2 py-1">

                    <input
                      type="checkbox"
                      checked={columns[key]}
                      onChange={() => setColumns({
                        ...columns,
                        [key]: !columns[key]
                      })}
                    />

                    {c}

                  </label>

                );

              })}

            </div>

          )}

        </div>

      </div>
      {/* META LEAD FILTERS UI */}

      {sourceFilter !== "leads" && (
        <div className="p-3 border rounded-lg bg-blue-50 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold text-gray-800">
              Meta Lead Filters
            </h3>

            <button
              type="button"
              onClick={() =>
                setMetaFilters({
                  campaign: "",
                  adSet: "",
                  ad: "",
                  form: "",
                  platform: "",
                  age: "",
                  education: "",
                  englishLevel: "",
                  demoTime: "",
                  zoom: "",
                  leadSource: "",
                  communityClicked: ""
                })
              }
              className="text-xs text-red-600 hover:underline"
            >
              Reset Meta Filters
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">

            {[
              { key: "campaign", label: "Campaign", options: campaignOptions },
              { key: "adSet", label: "Ad Set", options: adSetOptions },
              { key: "ad", label: "Ad", options: adOptions },
              { key: "form", label: "Form", options: formOptions },
              { key: "platform", label: "Platform", options: platformOptions },
              { key: "age", label: "Age", options: ageOptions },
              { key: "education", label: "Education", options: educationOptions },
              { key: "englishLevel", label: "English Level", options: englishLevelOptions },
              { key: "demoTime", label: "Demo Time", options: demoTimeOptions },
              { key: "zoom", label: "Zoom", options: zoomOptions }
            ].map((filter: any) => (
              <select
                key={filter.key}
                value={(metaFilters as any)[filter.key]}
                onChange={(e) =>
                  setMetaFilters((current) => ({
                    ...current,
                    [filter.key]: e.target.value,
                    ...(filter.key === "campaign"
                      ? { adSet: "", ad: "" }
                      : {}),
                    ...(filter.key === "adSet"
                      ? { ad: "" }
                      : {})
                  }))
                }
                className="w-full px-2 py-2 border rounded-md bg-white text-sm"
              >
                <option value="">All {filter.label}</option>
                {filter.options.map((option: string) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ))}

            <select
              value={metaFilters.leadSource}
              onChange={(e) =>
                setMetaFilters((current) => ({
                  ...current,
                  leadSource: e.target.value
                }))
              }
              className="w-full px-2 py-2 border rounded-md bg-white text-sm"
            >
              <option value="">All Lead Sources</option>
              <option value="meta_lead_form">Meta Lead Form</option>
              <option value="meta_ad">Meta Ad</option>
              <option value="meta_whatsapp">Meta WhatsApp</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="direct">Direct</option>
            </select>

            <select
              value={metaFilters.communityClicked}
              onChange={(e) =>
                setMetaFilters((current) => ({
                  ...current,
                  communityClicked: e.target.value
                }))
              }
              className="w-full px-2 py-2 border rounded-md bg-white text-sm"
            >
              <option value="">Community: All</option>
              <option value="true">Clicked</option>
              <option value="false">Not Clicked</option>
            </select>

          </div>
        </div>
      )}
      {/* WHATSAPP BOT / TEMPLATE REPLY FILTER UI */}

      <div className="flex flex-wrap items-center gap-2 p-3 border rounded-lg bg-gray-50">

        {/* CUSTOM BOT / TEMPLATE DROPDOWN */}
        <div className="relative flex-1 min-w-[280px] reply-filter-dropdown">

          <button
            type="button"
            onClick={() => setReplyDropdownOpen((open) => !open)}
            className="w-full px-3 py-2 border rounded-md bg-white text-sm text-left flex items-center justify-between gap-2"
          >
            <span className="truncate">
              {selectedTemplate
                ? selectedTemplate.template_name
                : selectedBot
                  ? selectedBot.flow?.nodes?.[0]?.question?.trim() || selectedBot.name
                  : "Select Bot / Template"}
            </span>

            <span className="text-gray-500 shrink-0">
              {replyDropdownOpen ? "▲" : "▼"}
            </span>
          </button>

          {replyDropdownOpen && (
            <div className="absolute left-0 top-full mt-1 w-full min-w-[420px] max-h-[420px] overflow-y-auto bg-white border rounded-md shadow-xl z-50">

              {/* TEMPLATES HEADING */}
              <div className="px-3 py-2 bg-gray-100 text-xs font-bold text-gray-700 sticky top-0">
                Templates
              </div>

              {whatsappTemplates.map((template: any) => {
                const linkedBots = botTemplates.filter(
                  (bot: any) => bot.source_template_id === template.id
                );

                return (
                  <button
                    type="button"
                    key={`template:${template.id}`}
                    onClick={() => {
                      setSelectedBotId(`template:${template.id}`);
                      setSelectedQuestionId("template-body");
                      setSelectedButtonId("");
                      setReplyDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left border-b hover:bg-blue-50 ${selectedBotId === `template:${template.id}`
                      ? "bg-blue-50"
                      : ""
                      }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">

                      {/* TEMPLATE NAME */}
                      {/* TEMPLATE NAME */}
                      <span className="text-sm font-semibold text-gray-800">
                        {template.template_name}
                      </span>

                      {/* TEMPLATE FIRST QUESTION */}
                      {(() => {
                        const fullQuestion =
                          template.components?.find(
                            (component: any) => component.type === "BODY"
                          )?.text?.trim() || "";

                        const shortQuestion =
                          fullQuestion.split(/\s+/).slice(0, 8).join(" ");

                        return fullQuestion ? (
                          <span
                            title={fullQuestion}
                            className="text-xs text-blue-700 cursor-help"
                          >
                            {shortQuestion}
                            {fullQuestion.split(/\s+/).length > 8 ? "..." : ""}
                          </span>
                        ) : null;
                      })()}

                      {/* LINKED BOT QUESTIONS */}
                      {linkedBots.map((bot: any) => {
                        const fullQuestion =
                          bot.flow?.nodes?.[0]?.question?.trim() || bot.name;

                        const shortQuestion =
                          fullQuestion.split(/\s+/).slice(0, 8).join(" ");

                        return (
                          <span
                            key={bot.id}
                            className="inline-flex items-center gap-2 text-xs text-green-700"
                          >
                            <span className="font-bold text-green-600">
                              ➜
                            </span>

                            <span
                              title={fullQuestion}
                              className="cursor-help"
                            >
                              {shortQuestion}
                              {fullQuestion.split(/\s+/).length > 8 ? "..." : ""}
                            </span>
                          </span>
                        );
                      })}

                    </div>
                  </button>
                );
              })}

              {whatsappTemplates.length === 0 && (
                <div className="px-3 py-3 text-sm text-gray-500">
                  No WhatsApp Templates found.
                </div>
              )}

              {/* INDEPENDENT BOTS */}
              <div className="px-3 py-2 bg-gray-100 text-xs font-bold text-gray-700 sticky top-0">
                Independent Bots
              </div>

              {botTemplates
                .filter(
                  (bot: any) =>
                    !whatsappTemplates.some(
                      (template: any) => template.id === bot.source_template_id
                    )
                )
                .map((bot: any) => {
                  const fullQuestion =
                    bot.flow?.nodes?.[0]?.question?.trim() || bot.name;

                  const shortQuestion =
                    fullQuestion.split(/\s+/).slice(0, 7).join(" ");

                  return (
                    <button
                      type="button"
                      key={`bot:${bot.id}`}
                      onClick={() => {
                        setSelectedBotId(`bot:${bot.id}`);
                        setSelectedQuestionId("");
                        setSelectedButtonId("");
                        setReplyDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-sm border-b hover:bg-blue-50 ${selectedBotId === `bot:${bot.id}`
                        ? "bg-blue-50"
                        : ""
                        }`}
                    >
                      <span title={fullQuestion}>
                        {shortQuestion}
                        {fullQuestion.split(/\s+/).length > 7 ? "..." : ""}
                      </span>
                    </button>
                  );
                })}

            </div>
          )}
        </div>

        {/* SELECT QUESTION - ONLY FOR BOT */}
        {selectedSourceType === "bot" && (
          <select
            value={selectedQuestionId}
            onChange={(e) => {
              setSelectedQuestionId(e.target.value);
              setSelectedButtonId("");
            }}
            className="px-3 py-2 border rounded-md text-sm min-w-[200px]"
          >
            <option value="">Select Question</option>

            {questionOptions.map((node: any) => (
              <option key={node.id} value={node.id}>
                {node.questionName || node.question || node.id}
              </option>
            ))}
          </select>
        )}

        {/* SELECT BUTTON REPLY */}
        <select
          value={selectedButtonId}
          onChange={(e) => setSelectedButtonId(e.target.value)}
          disabled={
            selectedSourceType === "template"
              ? !selectedTemplate
              : !selectedQuestionId
          }
          className="px-3 py-2 border rounded-md text-sm min-w-[180px] disabled:bg-gray-100"
        >
          <option value="">Select Button Reply</option>
          <option value="ALL">All</option>

          {buttonOptions.map((option: any) => (
            <option key={option.id} value={option.id}>
              {option.title}
            </option>
          ))}
        </select>
        <select
          value={replyFilterMode}
          onChange={(e) =>
            setReplyFilterMode(e.target.value as "include" | "exclude")
          }
          className="px-3 py-2 border rounded-md text-sm bg-white"
        >
          <option value="include">Include Matching</option>
          <option value="exclude">Exclude Matching</option>
        </select>
        {replyRules.length > 0 && (
          <div className="w-full border rounded-md bg-white p-3 space-y-2">
            <div className="font-semibold text-sm text-gray-700">
              Applied Reply Rules ({replyRules.length})
            </div>

            {replyRules.map((rule, index) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b last:border-b-0 py-2"
              >
                <div className="text-sm">
                  <span className="font-medium">Rule {index + 1}:</span>{" "}
                  {rule.label}
                  <span
                    className={`ml-2 text-xs font-semibold ${rule.mode === "exclude"
                        ? "text-red-600"
                        : "text-green-600"
                      }`}
                  >
                    {rule.mode === "exclude" ? "EXCLUDE" : "INCLUDE"}
                  </span>
                  <span className="ml-2 text-xs text-gray-500">
                    {rule.phones.length} contacts
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReplyRules((current) =>
                      current.filter((item) => item.id !== rule.id)
                    );
                    setSelectedIds([]);
                    setPage(1);
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        {/* APPLY FILTER */}
        <button
          onClick={handleApplyReplyFilter}
          disabled={replyFilterLoading}
          className="px-4 py-2 rounded-md text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {replyFilterLoading ? "Adding..." : "Add Rule"}
        </button>

        {/* CLEAR FILTER */}
        <button
          onClick={() => {
            setSelectedBotId("");
            setSelectedQuestionId("");
            setSelectedButtonId("");
            setReplyDropdownOpen(false);
            setReplyRules([]);
            setReplyFilterApplied(false);
            setReplyFilterMode("include");
            setSelectedIds([]);
            setPage(1);
            lastSelectedIndexRef.current = null;
          }}
          className="px-4 py-2 rounded-md text-sm border border-red-300 text-red-600 hover:bg-red-50"
        >
          Clear Filter
        </button>

        {replyFilterApplied && (
          <span className="text-sm font-medium text-green-700">
            Filtered Leads: {filtered.length}
          </span>
        )}

      </div>
      {/* TABLE */}

      <div className="overflow-auto max-h-[76vh]">

        <table className="w-full text-sm">

          <thead className="sticky top-0 bg-white shadow-sm text-gray-500">

            <tr>

              <th className="px-3 py-3 text-left">
                <input
                  type="checkbox"
                  checked={allFilteredLeadsSelected}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  aria-label="Select all filtered leads"
                  className="h-4 w-4"
                />
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold">
                Source
              </th>
              {columns.branch && (

                <th className="px-4 py-3 text-left text-xs font-semibold">

                  <div className="flex flex-col gap-1">



                    <select
                      className="text-xs border rounded"
                      value={filters.branch}
                      onChange={(e) => setFilters({
                        ...filters,
                        branch: e.target.value
                      })}
                    >
                      <option value="">Branch</option>
                      {branchList.map((b: any) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>

                  </div>

                </th>

              )}

              {columns.date && (

                <th
                  onClick={() => toggleSort("enquiry_date")}
                  className="px-4 py-3 text-left text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Enq_Date{arrow("enquiry_date")}
                </th>

              )}

              {columns.name && (

                <th
                  onClick={() => toggleSort("student_name")}
                  className="px-4 py-3 text-left text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Name{arrow("student_name")}
                </th>

              )}

              {columns.mobile && (

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Mobile
                </th>

              )}

              {columns.department && (

                <th className="px-4 py-3 text-left text-xs font-semibold">

                  <div className="flex flex-col gap-1">



                    <select
                      className="text-xs border rounded"
                      value={filters.department}
                      onChange={(e) => setFilters({
                        ...filters,
                        department: e.target.value
                      })}
                    >
                      <option value="">Department</option>
                      <option value="English">English</option>
                      <option value="Computer">Computer</option>
                      <option value="Both">Both (English + Computer)</option>
                      <option value="Blank">Blank</option>
                    </select>

                  </div>

                </th>

              )}

              {columns.course && (

                <th className="px-4 py-3 text-left text-xs font-semibold w-[180px] min-w-[180px] max-w-[180px]">

                  <div className="flex flex-col gap-1">



                    <select
                      className="text-xs border rounded"
                      value={filters.course}
                      onChange={(e) => setFilters({
                        ...filters,
                        course: e.target.value
                      })}
                    >
                      <option value="">Course</option>
                      {[...new Set(uniqueLeads.map(l => l.course))].map((d: any) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>

                  </div>

                </th>

              )}

              {columns.receipt && (

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Receipt
                </th>

              )}

              {columns.actions && (

                <th className="px-4 py-3 text-left text-xs font-semibold">
                  Actions
                </th>

              )}

            </tr>

          </thead>

          <tbody>

            {paginated.map((lead, index) => {

              const name = lead.student_name?.trim().toLowerCase();
              const amount = receiptMap[name] || 0;

              return (

                <tr
                  key={lead.id}
                  className={`
                    group
                    ${selectedIds.includes(lead.id)
                      ? "bg-blue-50 hover:bg-blue-100"
                      : "hover:bg-blue-100 odd:bg-white even:bg-gray-100"
                    }
                    transition
                  `}
                >

                  <td className="px-3 py-3.5">

                    <input
                      type="checkbox"
                      checked={selectedIds.includes(lead.id)}
                      onClick={(event) => {
                        handleLeadSelection(lead.id, index, event);
                      }}
                      onChange={() => undefined}
                      aria-label={`Select ${lead.student_name || "lead"}`}
                      className="h-4 w-4"
                    />

                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`px-2 py-1 rounded text-xs font-medium ${lead.source === "meta_leads"
                        ? "bg-blue-100 text-blue-700"
                        : "bg-green-100 text-green-700"
                        }`}
                    >
                      {lead.source === "meta_leads" ? "Meta" : "Online"}
                    </span>
                  </td>
                  {columns.branch && (

                    <td className="px-4 py-3.5">
                      {
                        branchList.find((b: any) => b.id === lead.branch_id)?.name || "-"
                      }
                    </td>

                  )}

                  {columns.date && (

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {lead.enquiry_date
                        ? new Date(lead.enquiry_date + "T00:00:00").toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "2-digit",
                        }).replace(",", "")
                        : ""}
                    </td>

                  )}

                  {columns.name && (

                    <td className="px-4 py-3.5 font-semibold text-gray-800 whitespace-nowrap">
                      {lead.student_name}
                    </td>

                  )}

                  {columns.mobile && (

                    <td className="px-4 py-3.5">

                      <a
                        href={`tel:${lead.mobile_number}`}
                        className="text-blue-600 hover:underline"
                      >
                        {lead.mobile_number}
                      </a>

                    </td>

                  )}

                  {columns.department && (

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {getDepartmentGroup(lead.department) === "Both"
                        ? "Both (English + Computer)"
                        : getDepartmentGroup(lead.department) === "Blank"
                          ? ""
                          : getDepartmentGroup(lead.department)}
                    </td>

                  )}

                  {columns.course && (

                    <td className="px-4 py-3.5 w-[180px] min-w-[180px] max-w-[180px] whitespace-normal break-words">
                      {lead.course}
                    </td>

                  )}

                  {columns.receipt && (

                    <td className="px-4 py-3.5 text-green-600 font-semibold">
                      {Number(amount).toFixed(2)}
                    </td>

                  )}

                  {columns.actions && (

                    <td className="px-4 py-3.5">

                      <div className="flex gap-3 opacity-0 group-hover:opacity-100 transition">

                        <button
                          onClick={() => handleEdit(lead)}
                          className="text-blue-600 hover:text-blue-800"
                        >
                          ✏️
                        </button>

                        <button
                          onClick={() => handleDelete(lead)}
                          className="text-red-600 hover:text-red-800"
                        >
                          🗑
                        </button>

                      </div>

                    </td>

                  )}

                </tr>

              );

            })}

          </tbody>

        </table>

      </div>

      {/* PAGINATION */}

      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 mt-2">

        {page > 1 && (
          <a
            className="cursor-pointer text-blue-600"
            onClick={() => setPage(page - 1)}
          >
            Prev
          </a>
        )}

        <span>
          Page {page} / {totalPages}
        </span>

        {page < totalPages && (
          <a
            className="cursor-pointer text-blue-600"
            onClick={() => setPage(page + 1)}
          >
            Next
          </a>
        )}

        <div className="flex items-center gap-2 ml-1">

          <span>Select Pages:</span>

          <input
            type="number"
            min="1"
            max={totalPages}
            value={fromPage}
            onChange={(e) => setFromPage(e.target.value)}
            className="w-14 h-7 border rounded px-2 text-sm"
            placeholder="From"
          />

          <span>To</span>

          <input
            type="number"
            min="1"
            max={totalPages}
            value={toPage}
            onChange={(e) => setToPage(e.target.value)}
            className="w-14 h-7 border rounded px-2 text-sm"
            placeholder="To"
          />

          <button
            onClick={handleSelectPageRange}
            className="h-7 px-2 rounded bg-blue-600 text-white text-sm hover:bg-blue-700"
          >
            Select Pages
          </button>

        </div>
      </div>

    </div>

  );

}
