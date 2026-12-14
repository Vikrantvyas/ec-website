
"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { usePermissions } from "@/lib/permissionsContext";
import {
    CalendarDays,
    Clock3,
    Users,
    Video,
    RefreshCw,
    ChevronDown,
    ChevronUp,
    Search,
    Pencil,
    Check,
    X,
    Trash2,
} from "lucide-react";

type ZoomSession = {
    id: number;
    meeting_id: string;
    meeting_uuid: string;
    meeting_topic: string | null;
    participant_id: string;
    participant_name: string;
    joined_at: string;
    left_at: string | null;
    duration_seconds: number | null;
    is_host: boolean;
};

type StudentSummary = {
    participant_id: string;
    participant_name: string;
    sessions: ZoomSession[];
    totalSeconds: number;
};

const TIME_ZONE = "Asia/Kolkata";

function getISTDate() {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function formatTime(value: string | null) {
    if (!value) return "In Progress";

    return new Date(value).toLocaleTimeString("en-IN", {
        timeZone: TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
    });
}

function formatDateTime(value: string | null) {
    if (!value) return "In Progress";

    return new Date(value).toLocaleString("en-IN", {
        timeZone: TIME_ZONE,
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

function formatDuration(seconds: number) {
    const safeSeconds = Math.max(0, seconds || 0);

    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const remainingSeconds = safeSeconds % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }

    if (minutes > 0) {
        return `${minutes}m ${remainingSeconds}s`;
    }

    return `${remainingSeconds}s`;
}

function isHostSession(session: ZoomSession) {
    return (
        session.is_host === true ||
        session.participant_name.trim().toLocaleLowerCase("en-IN") ===
            "english club indore".toLocaleLowerCase("en-IN")
    );
}

function getSessionDuration(session: ZoomSession) {
    if (session.duration_seconds !== null) {
        return session.duration_seconds;
    }

    if (!session.left_at) {
        return Math.max(
            0,
            Math.floor(
                (Date.now() - new Date(session.joined_at).getTime()) / 1000
            )
        );
    }

    return 0;
}

export default function ZoomMeetingReportPage() {
    const { role } = usePermissions();
    const isSuperAdmin = role?.trim().toLowerCase() === "super admin";
    const [selectedDate, setSelectedDate] = useState(getISTDate());
    const [sessions, setSessions] = useState<ZoomSession[]>([]);
    const [allMeetingSessions, setAllMeetingSessions] = useState<ZoomSession[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [activeTab, setActiveTab] = useState<
        "students" | "meetings" | "daily"
    >("students");
    const [expandedStudent, setExpandedStudent] = useState<string | null>(
        null
    );
    const [expandedMeeting, setExpandedMeeting] = useState<string | null>(
        null
    );
    const [expandedMeetingStudent, setExpandedMeetingStudent] = useState<string | null>(null);
    const [editingNameSessionId, setEditingNameSessionId] = useState<number | null>(null);
    const [editingNameValue, setEditingNameValue] = useState("");
    const [savingName, setSavingName] = useState(false);
    const [nameEditMessage, setNameEditMessage] = useState("");
    const [studentToDelete, setStudentToDelete] = useState<StudentSummary | null>(null);
    const [deletingStudent, setDeletingStudent] = useState(false);
    const [deleteError, setDeleteError] = useState("");
    const [deleteSuccess, setDeleteSuccess] = useState("");
    const [meetingStudentToDelete, setMeetingStudentToDelete] = useState<{
        meeting_uuid: string;
        meeting_id: string;
        meeting_topic: string;
        student_name: string;
    } | null>(null);
    const [deletingMeetingStudent, setDeletingMeetingStudent] = useState(false);
    const [meetingToDelete, setMeetingToDelete] = useState<{
        meeting_uuid: string;
        meeting_id: string;
        meeting_topic: string;
        startAt: string;
        endAt: string | null;
        studentCount: number;
    } | null>(null);
    const [deletingMeeting, setDeletingMeeting] = useState(false);

    const startNameEdit = (session: ZoomSession) => {
        setEditingNameSessionId(session.id);
        setEditingNameValue(session.participant_name);
        setNameEditMessage("");
    };

    const cancelNameEdit = () => {
        setEditingNameSessionId(null);
        setEditingNameValue("");
    };

    const saveParticipantName = async (session: ZoomSession) => {
        const newName = editingNameValue.trim();
        const oldName = session.participant_name;

        if (!newName) {
            setNameEditMessage("Student name cannot be empty.");
            return;
        }

        if (newName === oldName) {
            cancelNameEdit();
            return;
        }

        setSavingName(true);
        setNameEditMessage("");

        // Rename matching sessions only inside this exact Zoom meeting.
        const { error: updateError } = await supabase
            .from("zoom_participant_sessions")
            .update({ participant_name: newName })
            .eq("meeting_uuid", session.meeting_uuid)
            .eq("participant_name", oldName);

        if (updateError) {
            console.error("ZOOM PARTICIPANT NAME UPDATE ERROR:", updateError);
            setNameEditMessage(updateError.message);
            setSavingName(false);
            return;
        }

        setSessions((current) => current.map((item) =>
            item.meeting_uuid === session.meeting_uuid &&
            item.participant_name === oldName
                ? { ...item, participant_name: newName }
                : item
        ));

        setEditingNameSessionId(null);
        setEditingNameValue("");
        setNameEditMessage(`Name updated to ${newName} in this meeting.`);
        setSavingName(false);
    };

    const deleteStudentGlobally = async () => {
        if (!studentToDelete || deletingStudent) return;

        setDeletingStudent(true);
        setDeleteError("");
        setDeleteSuccess("");

        const { error: rpcError } = await supabase.rpc(
            "delete_zoom_student_globally",
            { p_student_name: studentToDelete.participant_name }
        );

        if (rpcError) {
            console.error("ZOOM GLOBAL STUDENT DELETE ERROR:", rpcError);
            setDeleteError(rpcError.message || "Student delete failed.");
            setDeletingStudent(false);
            return;
        }

        const deletedName = studentToDelete.participant_name;
        setStudentToDelete(null);
        setExpandedStudent(null);
        setDeleteSuccess(`${deletedName} and their Zoom attendance records have been deleted from all meetings.`);
        setDeletingStudent(false);
        await fetchReport(true);
    };

    const deleteStudentFromMeeting = async () => {
        if (!meetingStudentToDelete || deletingMeetingStudent) return;

        setDeletingMeetingStudent(true);
        setDeleteError("");
        setDeleteSuccess("");

        const { error: rpcError } = await supabase.rpc(
            "delete_zoom_student_from_meeting",
            {
                p_meeting_uuid: meetingStudentToDelete.meeting_uuid,
                p_student_name: meetingStudentToDelete.student_name,
            }
        );

        if (rpcError) {
            console.error("ZOOM MEETING STUDENT DELETE ERROR:", rpcError);
            setDeleteError(rpcError.message || "Student delete from meeting failed.");
            setDeletingMeetingStudent(false);
            return;
        }

        const deletedName = meetingStudentToDelete.student_name;
        const meetingTopic = meetingStudentToDelete.meeting_topic;
        setMeetingStudentToDelete(null);
        setExpandedMeetingStudent(null);
        setDeleteSuccess(
            `${deletedName}'s attendance sessions have been deleted from ${meetingTopic} only. Other meetings are unchanged.`
        );
        setDeletingMeetingStudent(false);
        await fetchReport(true);
    };

    const deleteMeetingCompletely = async () => {
        if (!meetingToDelete || deletingMeeting) return;

        setDeletingMeeting(true);
        setDeleteError("");
        setDeleteSuccess("");

        const { error: rpcError } = await supabase.rpc(
            "delete_zoom_meeting",
            { p_meeting_uuid: meetingToDelete.meeting_uuid }
        );

        if (rpcError) {
            console.error("ZOOM COMPLETE MEETING DELETE ERROR:", rpcError);
            setDeleteError(rpcError.message || "Meeting delete failed.");
            setDeletingMeeting(false);
            return;
        }

        const deletedMeetingTopic = meetingToDelete.meeting_topic;
        const deletedMeetingId = meetingToDelete.meeting_id;
        setMeetingToDelete(null);
        setExpandedMeeting(null);
        setExpandedMeetingStudent(null);
        setDeleteSuccess(
            `${deletedMeetingTopic} (Meeting ID: ${deletedMeetingId}) and all its attendance records have been deleted.`
        );
        setDeletingMeeting(false);
        await fetchReport(true);
    };

    const fetchReport = useCallback(async (manual = false) => {
        if (manual) {
            setRefreshing(true);
        } else {
            setLoading(true);
        }

        setError("");

        // Convert selected IST calendar date to UTC boundaries.
        // IST is UTC +05:30.
        const startIST = new Date(
            `${selectedDate}T00:00:00+05:30`
        );

        const endIST = new Date(
            `${selectedDate}T23:59:59.999+05:30`
        );

        const { data, error: fetchError } = await supabase
            .from("zoom_participant_sessions")
            .select(`
        id,
        meeting_id,
        meeting_uuid,
        meeting_topic,
        participant_id,
        participant_name,
        joined_at,
        left_at,
        duration_seconds,
        is_host
      `)
            .gte("joined_at", startIST.toISOString())
            .lte("joined_at", endIST.toISOString())
            .order("joined_at", { ascending: false })
            .limit(5000);

        if (fetchError) {
            console.error("ZOOM REPORT ERROR:", fetchError);

            setError(fetchError.message);
            setSessions([]);
            setAllMeetingSessions([]);
        } else {
            const allRows = (data || []) as ZoomSession[];
            // Keep all rows for actual meeting start/end timestamps.
            // Host rows are excluded from student attendance and counts.
            setAllMeetingSessions(allRows);
            setSessions(allRows.filter((session) => !isHostSession(session)));
        }

        setLoading(false);
        setRefreshing(false);
    }, [selectedDate]);

    useEffect(() => {
        void fetchReport();
    }, [fetchReport]);

    const studentSummaries = useMemo(() => {
        const map = new Map<string, StudentSummary>();

        sessions.forEach((session) => {
            // Daily/student-wise unique identity is the normalized student name.
            // A blank name falls back to participant_id to avoid merging unknown users.
            const normalizedName = session.participant_name.trim().toLocaleLowerCase("en-IN");
            const key = normalizedName || `unknown:${session.participant_id}`;

            if (!map.has(key)) {
                map.set(key, {
                    participant_id: key,
                    participant_name: session.participant_name,
                    sessions: [],
                    totalSeconds: 0,
                });
            }

            const student = map.get(key)!;

            student.sessions.push(session);
            student.totalSeconds += getSessionDuration(session);

            // Sessions are fetched newest-first, so keep the first (latest) name.
        });

        return Array.from(map.values()).sort(
            (a, b) => b.totalSeconds - a.totalSeconds
        );
    }, [sessions]);

    const meetingSummaries = useMemo(() => {
        const map = new Map<
            string,
            {
                meeting_id: string;
                meeting_uuid: string;
                meeting_topic: string;
                sessions: ZoomSession[];
                participants: Set<string>;
                totalSeconds: number;
                studentGroups: { key: string; name: string; sessions: ZoomSession[] }[];
                startAt: string;
                endAt: string | null;
            }
        >();

        sessions.filter((session) => !isHostSession(session)).forEach((session) => {
            const key = session.meeting_uuid;

            if (!map.has(key)) {
                map.set(key, {
                    meeting_id: session.meeting_id,
                    meeting_uuid: key,
                    meeting_topic:
                        session.meeting_topic || "Zoom Meeting",
                    sessions: [],
                    participants: new Set<string>(),
                    totalSeconds: 0,
                    studentGroups: [],
                    startAt: session.joined_at,
                    endAt: session.left_at,
                });
            }

            const meeting = map.get(key)!;

            meeting.sessions.push(session);
            if (new Date(session.joined_at).getTime() < new Date(meeting.startAt).getTime()) {
                meeting.startAt = session.joined_at;
            }
            // Count a student once per distinct Zoom meeting instance, even if
            // the same person reconnects or Zoom assigns a new participant ID.
            const normalizedName = session.participant_name.trim().toLocaleLowerCase("en-IN");
            const studentKey = normalizedName || `unknown:${session.participant_id}`;
            meeting.participants.add(studentKey);

            // Group repeated joins under one student row within this meeting.
            let studentGroup = meeting.studentGroups.find((item) => item.key === studentKey);
            if (!studentGroup) {
                studentGroup = {
                    key: studentKey,
                    name: session.participant_name || "Unknown Student",
                    sessions: [],
                };
                meeting.studentGroups.push(studentGroup);
            }
            studentGroup.sessions.push(session);
            meeting.totalSeconds += getSessionDuration(session);
        });

        // Use all rows (including host) to determine the actual meeting window.
        const allRowsByMeeting = new Map<string, ZoomSession[]>();
        allMeetingSessions.forEach((session) => {
            const rows = allRowsByMeeting.get(session.meeting_uuid) || [];
            rows.push(session);
            allRowsByMeeting.set(session.meeting_uuid, rows);
        });

        map.forEach((meeting) => {
            const rows = allRowsByMeeting.get(meeting.meeting_uuid) || meeting.sessions;
            if (rows.length > 0) {
                meeting.startAt = rows.reduce(
                    (earliest, row) => new Date(row.joined_at).getTime() < new Date(earliest).getTime()
                        ? row.joined_at : earliest,
                    rows[0].joined_at
                );
                meeting.endAt = rows.some((row) => !row.left_at)
                    ? null
                    : rows.reduce(
                        (latest, row) => new Date(row.left_at || 0).getTime() > new Date(latest || 0).getTime()
                            ? row.left_at : latest,
                        rows[0].left_at
                    );

                // Class duration is the actual meeting window, not the sum
                // of every student's individual attendance duration.
                const meetingStartMs = new Date(meeting.startAt).getTime();
                const meetingEndMs = meeting.endAt
                    ? new Date(meeting.endAt).getTime()
                    : Date.now();

                meeting.totalSeconds = Math.max(
                    0,
                    Math.floor((meetingEndMs - meetingStartMs) / 1000)
                );
            }
        });

        return Array.from(map.values()).sort(
            (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime()
        );
    }, [sessions, allMeetingSessions]);

    const totalStudents = studentSummaries.length;
    const totalMeetings = meetingSummaries.length;

    // Total Class Time is the sum of meeting durations, not student
    // attendance durations (which can exceed the actual class duration).
    const totalDuration = meetingSummaries.reduce(
        (total, meeting) => total + meeting.totalSeconds,
        0
    );

    const activeSessions = sessions.filter(
        (session) => !session.left_at
    ).length;

    const filteredStudents = studentSummaries.filter((student) =>
        student.participant_name
            .toLowerCase()
            .includes(search.toLowerCase())
    );

    const filteredMeetings = meetingSummaries.filter((meeting) =>
        meeting.meeting_topic
            .toLowerCase()
            .includes(search.toLowerCase()) ||
        meeting.meeting_id.includes(search)
    );

    return (
        <div className="min-h-screen bg-gray-50 p-4 md:p-6">
            <div className="mx-auto max-w-[1500px] space-y-5">

                {/* PAGE HEADER */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-800">
                            Zoom Meeting Report
                        </h1>

                        <p className="mt-1 text-sm text-gray-500">
                            Student attendance and class duration report
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => void fetchReport(true)}
                        disabled={loading || refreshing}
                        className="flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
                    >
                        <RefreshCw
                            size={16}
                            className={refreshing ? "animate-spin" : ""}
                        />
                        Refresh
                    </button>
                </div>

                {/* DATE FILTER */}
                <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                        <CalendarDays size={18} />
                        Select Date
                    </div>

                    <input
                        type="date"
                        value={selectedDate}
                        max={getISTDate()}
                        onChange={(e) => {
                            setSelectedDate(e.target.value);
                            setExpandedStudent(null);
                            setExpandedMeeting(null);
                        }}
                        className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />

                    <span className="text-xs text-gray-500">
                        All dates and times in Indian Standard Time (IST)
                    </span>
                </div>

                {/* ERROR */}
                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                        {error}
                    </div>
                )}

                {deleteSuccess && (
                    <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                        {deleteSuccess}
                    </div>
                )}

                {deleteError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {deleteError}
                    </div>
                )}

                {/* SUMMARY CARDS */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">

                    <div className="rounded-xl border bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-gray-500">
                                Total Students
                            </span>
                            <Users size={20} className="text-blue-600" />
                        </div>

                        <div className="mt-2 text-2xl font-bold text-gray-800">
                            {totalStudents}
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-gray-500">
                                Total Meetings
                            </span>
                            <Video size={20} className="text-purple-600" />
                        </div>

                        <div className="mt-2 text-2xl font-bold text-gray-800">
                            {totalMeetings}
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-gray-500">
                                Total Class Time
                            </span>
                            <Clock3 size={20} className="text-green-600" />
                        </div>

                        <div className="mt-2 text-2xl font-bold text-gray-800">
                            {formatDuration(totalDuration)}
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-gray-500">
                                Currently Active
                            </span>
                            <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                        </div>

                        <div className="mt-2 text-2xl font-bold text-gray-800">
                            {activeSessions}
                        </div>
                    </div>

                </div>

                {/* TABS */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b">
                    <div className="flex gap-5">
                        <button
                            type="button"
                            onClick={() => setActiveTab("students")}
                            className={`border-b-2 px-2 py-3 text-sm font-semibold ${activeTab === "students"
                                ? "border-blue-600 text-blue-700"
                                : "border-transparent text-gray-500"
                                }`}
                        >
                            Student-wise Report
                        </button>

                        <button
                            type="button"
                            onClick={() => setActiveTab("meetings")}
                            className={`border-b-2 px-2 py-3 text-sm font-semibold ${activeTab === "meetings"
                                ? "border-blue-600 text-blue-700"
                                : "border-transparent text-gray-500"
                                }`}
                        >
                            Meeting-wise Report
                        </button>

                        <button
                            type="button"
                            onClick={() => setActiveTab("daily")}
                            className={`border-b-2 px-2 py-3 text-sm font-semibold ${activeTab === "daily"
                                ? "border-blue-600 text-blue-700"
                                : "border-transparent text-gray-500"
                                }`}
                        >
                            Daily Summary
                        </button>
                    </div>

                    {activeTab !== "daily" && (
                    <div className="relative mb-2">
                        <Search
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        />

                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={
                                activeTab === "students"
                                    ? "Search student..."
                                    : "Search meeting..."
                            }
                            className="w-56 rounded-lg border py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                        />
                    </div>
                    )}
                </div>

                {/* REPORT CONTENT */}
                <div className="overflow-hidden rounded-xl border bg-white shadow-sm">

                    {loading ? (
                        <div className="p-12 text-center text-sm text-gray-500">
                            Loading Zoom report...
                        </div>
                    ) : sessions.length === 0 ? (
                        <div className="p-12 text-center">
                            <Video
                                size={35}
                                className="mx-auto mb-3 text-gray-300"
                            />

                            <p className="font-medium text-gray-700">
                                No attendance records found
                            </p>

                            <p className="mt-1 text-sm text-gray-500">
                                Selected date par koi Zoom attendance record nahi hai.
                            </p>
                        </div>
                    ) : activeTab === "students" ? (

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[700px] text-left text-sm">

                                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                    <tr>
                                        <th className="px-4 py-3">Student Name</th>
                                        <th className="px-4 py-3">Join Count</th>
                                        <th className="px-4 py-3">Total Duration</th>
                                        <th className="px-4 py-3">Last Join</th>
                                        <th className="px-4 py-3">Actions</th>
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-gray-100">
                                    {filteredStudents.map((student) => (
                                        <Fragment key={student.participant_id}>
                                            <tr
                                                className="hover:bg-gray-50"
                                            >
                                                <td className="px-4 py-3 font-medium text-gray-800">
                                                    {student.participant_name}
                                                </td>

                                                <td className="px-4 py-3">
                                                    {student.sessions.length}
                                                </td>

                                                <td className="px-4 py-3 font-semibold text-green-700">
                                                    {formatDuration(student.totalSeconds)}
                                                </td>

                                                <td className="px-4 py-3 text-gray-600">
                                                    {formatTime(
                                                        student.sessions
                                                            .reduce((latest, item) =>
                                                                new Date(item.joined_at) >
                                                                    new Date(latest.joined_at)
                                                                    ? item
                                                                    : latest
                                                            ).joined_at
                                                    )}
                                                </td>

                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setExpandedStudent(
                                                                    expandedStudent === student.participant_id
                                                                        ? null
                                                                        : student.participant_id
                                                                )
                                                            }
                                                            className="flex items-center gap-1 text-blue-600 hover:text-blue-800"
                                                        >
                                                            {expandedStudent === student.participant_id
                                                                ? "Hide"
                                                                : "View"}

                                                            {expandedStudent === student.participant_id
                                                                ? <ChevronUp size={15} />
                                                                : <ChevronDown size={15} />}
                                                        </button>

                                                        {isSuperAdmin && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setDeleteError("");
                                                                    setStudentToDelete(student);
                                                                }}
                                                                title="Delete this student from all Zoom meetings"
                                                                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                                                            >
                                                                <Trash2 size={14} />
                                                                Delete
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>

                                            {expandedStudent === student.participant_id && (
                                                <tr key={`${student.participant_id}-details`}>
                                                    <td colSpan={5} className="bg-gray-50 px-4 py-3">
                                                        <div className="space-y-2">
                                                            {student.sessions.map((session) => (
                                                                <div
                                                                    key={session.id}
                                                                    className="grid grid-cols-1 gap-2 rounded-lg border bg-white p-3 sm:grid-cols-4"
                                                                >
                                                                    <div>
                                                                        <p className="text-xs text-gray-400">
                                                                            Meeting
                                                                        </p>
                                                                        <p className="text-sm font-medium">
                                                                            {session.meeting_topic || session.meeting_id}
                                                                        </p>
                                                                    </div>

                                                                    <div>
                                                                        <p className="text-xs text-gray-400">
                                                                            Join
                                                                        </p>
                                                                        <p className="text-sm">
                                                                            {formatDateTime(session.joined_at)}
                                                                        </p>
                                                                    </div>

                                                                    <div>
                                                                        <p className="text-xs text-gray-400">
                                                                            Leave
                                                                        </p>
                                                                        <p className="text-sm">
                                                                            {formatDateTime(session.left_at)}
                                                                        </p>
                                                                    </div>

                                                                    <div>
                                                                        <p className="text-xs text-gray-400">
                                                                            Duration
                                                                        </p>
                                                                        <p className="text-sm font-semibold text-green-700">
                                                                            {formatDuration(
                                                                                getSessionDuration(session)
                                                                            )}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    ))}
                                </tbody>

                            </table>

                            {filteredStudents.length === 0 && (
                                <div className="p-8 text-center text-sm text-gray-500">
                                    No matching students found.
                                </div>
                            )}
                        </div>

                    ) : activeTab === "meetings" ? (

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1100px] text-left text-sm">

                                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                    <tr>
                                        <th className="px-4 py-3">Meeting</th>
                                        <th className="px-4 py-3">Meeting ID</th>
                                        <th className="px-4 py-3">Start Time</th>
                                        <th className="px-4 py-3">End Time</th>
                                        <th className="px-4 py-3">Students</th>
                                        <th className="px-4 py-3">Total Class Time</th>
                                        <th className="px-4 py-3">Details</th>
                                        {isSuperAdmin && <th className="px-4 py-3">Actions</th>}
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-gray-100">
                                    {filteredMeetings.map((meeting) => (
                                        <Fragment key={meeting.meeting_uuid}>
                                            <tr
                                                className="hover:bg-gray-50"
                                            >
                                                <td className="px-4 py-3 font-medium text-gray-800">
                                                    {meeting.meeting_topic}
                                                </td>

                                                <td className="px-4 py-3 text-gray-600">
                                                    {meeting.meeting_id}
                                                </td>

                                                <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                                                    {formatDateTime(meeting.startAt)}
                                                </td>

                                                <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                                                    {formatDateTime(meeting.endAt)}
                                                </td>

                                                <td className="px-4 py-3">
                                                    {meeting.participants.size}
                                                </td>

                                                <td className="px-4 py-3 font-semibold text-green-700">
                                                    {formatDuration(meeting.totalSeconds)}
                                                </td>

                                                <td className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setExpandedMeeting(
                                                                expandedMeeting === meeting.meeting_uuid
                                                                    ? null
                                                                    : meeting.meeting_uuid
                                                            )
                                                        }
                                                        className="flex items-center gap-1 text-blue-600 hover:text-blue-800"
                                                    >
                                                        {expandedMeeting === meeting.meeting_uuid
                                                            ? "Hide"
                                                            : "View"}

                                                        {expandedMeeting === meeting.meeting_uuid
                                                            ? <ChevronUp size={15} />
                                                            : <ChevronDown size={15} />}
                                                    </button>
                                                </td>
                                                {isSuperAdmin && (
                                                    <td className="px-4 py-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setDeleteError("");
                                                                setMeetingToDelete({
                                                                    meeting_uuid: meeting.meeting_uuid,
                                                                    meeting_id: meeting.meeting_id,
                                                                    meeting_topic: meeting.meeting_topic,
                                                                    startAt: meeting.startAt,
                                                                    endAt: meeting.endAt,
                                                                    studentCount: meeting.participants.size,
                                                                });
                                                            }}
                                                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-red-600 hover:bg-red-50"
                                                            title="Delete this complete Zoom meeting and all its attendance records"
                                                        >
                                                            <Trash2 size={14} />
                                                            Delete Meeting
                                                        </button>
                                                    </td>
                                                )}
                                            </tr>

                                            {expandedMeeting === meeting.meeting_uuid && (
                                                <tr key={`${meeting.meeting_uuid}-details`}>
                                                    <td colSpan={isSuperAdmin ? 8 : 7} className="bg-gray-50 px-4 py-3">
                                                        <div className="space-y-2">
                                                            {nameEditMessage && (
                                                                <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-700">
                                                                    {nameEditMessage}
                                                                </p>
                                                            )}
                                                            {meeting.studentGroups.map((studentGroup) => {
                                                                const firstSession = studentGroup.sessions[0];
                                                                const groupKey = `${meeting.meeting_uuid}:${studentGroup.key}`;
                                                                const isStudentExpanded = expandedMeetingStudent === groupKey;

                                                                return (
                                                                    <div key={groupKey} className="space-y-2">
                                                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3">
                                                                            <div className="flex items-center gap-2">
                                                                                <span className="text-sm font-medium text-gray-800">{studentGroup.name}</span>
                                                                                {editingNameSessionId === firstSession.id ? (
                                                                                    <div className="flex items-center gap-1">
                                                                                        <input
                                                                                            type="text"
                                                                                            value={editingNameValue}
                                                                                            onChange={(e) => setEditingNameValue(e.target.value)}
                                                                                            autoFocus
                                                                                            disabled={savingName}
                                                                                            className="w-full max-w-[200px] rounded border px-2 py-1 text-sm outline-none focus:border-blue-500"
                                                                                        />
                                                                                        <button type="button" onClick={() => void saveParticipantName(firstSession)} disabled={savingName} className="rounded p-1 text-green-600 hover:bg-green-50 disabled:opacity-50" title="Save name"><Check size={16} /></button>
                                                                                        <button type="button" onClick={cancelNameEdit} disabled={savingName} className="rounded p-1 text-gray-500 hover:bg-gray-100" title="Cancel"><X size={16} /></button>
                                                                                    </div>
                                                                                ) : (
                                                                                    <button type="button" onClick={() => startNameEdit(firstSession)} title="Edit student name in this meeting" className="rounded p-1 text-blue-600 hover:bg-blue-50"><Pencil size={14} /></button>
                                                                                )}
                                                                            </div>
                                                                            <div className="flex flex-wrap items-center gap-3 text-sm">
                                                                                <span className="text-gray-600">Sessions: <strong>{studentGroup.sessions.length}</strong></span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setExpandedMeetingStudent(isStudentExpanded ? null : groupKey)}
                                                                                    className="flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800"
                                                                                >
                                                                                    {isStudentExpanded ? "Hide Sessions" : "View Sessions"}
                                                                                    {isStudentExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                                                                </button>
                                                                                {isSuperAdmin && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                            setDeleteError("");
                                                                                            setMeetingStudentToDelete({
                                                                                                meeting_uuid: meeting.meeting_uuid,
                                                                                                meeting_id: meeting.meeting_id,
                                                                                                meeting_topic: meeting.meeting_topic,
                                                                                                student_name: studentGroup.name,
                                                                                            });
                                                                                        }}
                                                                                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-red-600 hover:bg-red-50"
                                                                                        title="Delete this student only from this meeting"
                                                                                    >
                                                                                        <Trash2 size={14} />
                                                                                        Delete
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                        {isStudentExpanded && studentGroup.sessions.map((session, index) => (
                                                                            <div key={session.id} className="grid grid-cols-1 gap-2 rounded-lg border bg-white p-3 sm:grid-cols-4 sm:ml-5">
                                                                                <div>
                                                                                    <p className="text-xs text-gray-400">Session {index + 1}</p>
                                                                                    <p className="text-sm font-medium">Join / Leave Record</p>
                                                                                </div>
                                                                                <div>
                                                                                    <p className="text-xs text-gray-400">Join</p>
                                                                                    <p className="text-sm">{formatDateTime(session.joined_at)}</p>
                                                                                </div>
                                                                                <div>
                                                                                    <p className="text-xs text-gray-400">Leave</p>
                                                                                    <p className="text-sm">{formatDateTime(session.left_at)}</p>
                                                                                </div>
                                                                                <div>
                                                                                    <p className="text-xs text-gray-400">Duration</p>
                                                                                    <p className="text-sm font-semibold text-green-700">{formatDuration(getSessionDuration(session))}</p>
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                           </Fragment>
))}
                                </tbody>

                            </table>

                            {filteredMeetings.length === 0 && (
                                <div className="p-8 text-center text-sm text-gray-500">
                                    No matching meetings found.
                                </div>
                            )}
                        </div>

                    ) : (

                        <div className="space-y-6 p-4 md:p-6">
                            <div>
                                <h2 className="text-lg font-bold text-gray-800">
                                    Daily Attendance Summary
                                </h2>
                                <p className="mt-1 text-sm text-gray-500">
                                    {new Date(`${selectedDate}T00:00:00+05:30`).toLocaleDateString("en-IN", {
                                        timeZone: TIME_ZONE,
                                        day: "2-digit",
                                        month: "long",
                                        year: "numeric",
                                    })} — Daily report in Indian Standard Time
                                </p>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                <div className="rounded-lg border bg-blue-50 p-4">
                                    <p className="text-sm text-blue-700">Unique Students</p>
                                    <p className="mt-1 text-2xl font-bold text-blue-900">{totalStudents}</p>
                                </div>
                                <div className="rounded-lg border bg-purple-50 p-4">
                                    <p className="text-sm text-purple-700">Meetings Conducted</p>
                                    <p className="mt-1 text-2xl font-bold text-purple-900">{totalMeetings}</p>
                                </div>
                                <div className="rounded-lg border bg-green-50 p-4">
                                    <p className="text-sm text-green-700">Total Join Sessions</p>
                                    <p className="mt-1 text-2xl font-bold text-green-900">{sessions.length}</p>
                                </div>
                                <div className="rounded-lg border bg-amber-50 p-4">
                                    <p className="text-sm text-amber-700">Total Attendance Time</p>
                                    <p className="mt-1 text-2xl font-bold text-amber-900">{formatDuration(totalDuration)}</p>
                                </div>
                            </div>

                            <section>
                                <h3 className="mb-3 text-base font-semibold text-gray-800">
                                    Student Attendance
                                </h3>
                                <div className="overflow-x-auto rounded-lg border">
                                    <table className="w-full min-w-[600px] text-left text-sm">
                                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                            <tr>
                                                <th className="px-4 py-3">#</th>
                                                <th className="px-4 py-3">Student Name</th>
                                                <th className="px-4 py-3">Join Count</th>
                                                <th className="px-4 py-3">Total Duration</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {studentSummaries.map((student, index) => (
                                                <tr key={student.participant_id}>
                                                    <td className="px-4 py-3 text-gray-500">{index + 1}</td>
                                                    <td className="px-4 py-3 font-medium text-gray-800">{student.participant_name}</td>
                                                    <td className="px-4 py-3">{student.sessions.length}</td>
                                                    <td className="px-4 py-3 font-semibold text-green-700">
                                                        {formatDuration(student.totalSeconds)}
                                                    </td>
                                                </tr>
                                            ))}
                                            {studentSummaries.length === 0 && (
                                                <tr>
                                                    <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                                                        No student attendance found.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                            <section>
                                <h3 className="mb-3 text-base font-semibold text-gray-800">
                                    Meeting Summary
                                </h3>
                                <div className="overflow-x-auto rounded-lg border">
                                    <table className="w-full min-w-[1000px] text-left text-sm">
                                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                            <tr>
                                                <th className="px-4 py-3">#</th>
                                                <th className="px-4 py-3">Meeting</th>
                                                <th className="px-4 py-3">Meeting ID</th>
                                                <th className="px-4 py-3">Start Time</th>
                                                <th className="px-4 py-3">End Time</th>
                                                <th className="px-4 py-3">Students</th>
                                                <th className="px-4 py-3">Attendance Time</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {meetingSummaries.map((meeting, index) => (
                                                <tr key={meeting.meeting_uuid}>
                                                    <td className="px-4 py-3 text-gray-500">{index + 1}</td>
                                                    <td className="px-4 py-3 font-medium text-gray-800">{meeting.meeting_topic}</td>
                                                    <td className="px-4 py-3 text-gray-600">{meeting.meeting_id}</td>
                                                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">{formatDateTime(meeting.startAt)}</td>
                                                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">{formatDateTime(meeting.endAt)}</td>
                                                    <td className="px-4 py-3">{meeting.participants.size}</td>
                                                    <td className="px-4 py-3 font-semibold text-green-700">
                                                        {formatDuration(meeting.totalSeconds)}
                                                    </td>
                                                </tr>
                                            ))}
                                            {meetingSummaries.length === 0 && (
                                                <tr>
                                                    <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                                                        No meeting records found.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        </div>
                    )}

                </div>

                {meetingToDelete && isSuperAdmin && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="zoom-complete-meeting-delete-title"
                            className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl"
                        >
                            <div className="mb-3 flex items-center gap-2 text-red-600">
                                <Trash2 size={21} />
                                <h2 id="zoom-complete-meeting-delete-title" className="text-lg font-bold">
                                    Delete Complete Meeting?
                                </h2>
                            </div>

                            <p className="text-sm text-gray-700">
                                You are about to permanently delete this exact Zoom meeting and all attendance data linked to it:
                            </p>

                            <div className="my-3 space-y-2 rounded-lg bg-gray-50 p-3">
                                <div>
                                    <p className="text-xs text-gray-500">Meeting Topic</p>
                                    <p className="font-semibold text-gray-900">{meetingToDelete.meeting_topic}</p>
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div>
                                        <p className="text-xs text-gray-500">Meeting ID</p>
                                        <p className="font-semibold text-gray-900">{meetingToDelete.meeting_id}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-500">Unique Meeting Instance</p>
                                        <p className="break-all text-xs font-medium text-gray-800">{meetingToDelete.meeting_uuid}</p>
                                    </div>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Start Time (IST)</p>
                                    <p className="text-sm font-medium text-gray-900">{formatDateTime(meetingToDelete.startAt)}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Students</p>
                                    <p className="font-semibold text-gray-900">{meetingToDelete.studentCount}</p>
                                </div>
                            </div>

                            <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-600">
                                <li>All student attendance sessions for this meeting will be deleted.</li>
                                <li>All join, leave and duration records linked to this exact meeting instance will be removed.</li>
                                <li>Other meetings, including meetings using the same Meeting ID, will remain safe.</li>
                                <li>This action is permanent and cannot be undone.</li>
                            </ul>

                            {deleteError && (
                                <p className="mb-3 rounded-md bg-red-50 p-2 text-sm text-red-700">
                                    {deleteError}
                                </p>
                            )}

                            <div className="flex flex-wrap justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!deletingMeeting) {
                                            setMeetingToDelete(null);
                                            setDeleteError("");
                                        }
                                    }}
                                    disabled={deletingMeeting}
                                    className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void deleteMeetingCompletely()}
                                    disabled={deletingMeeting}
                                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <Trash2 size={15} />
                                    {deletingMeeting ? "Deleting Meeting..." : "Yes, Delete Complete Meeting"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {meetingStudentToDelete && isSuperAdmin && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="zoom-meeting-student-delete-title"
                            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
                        >
                            <div className="mb-3 flex items-center gap-2 text-red-600">
                                <Trash2 size={21} />
                                <h2 id="zoom-meeting-student-delete-title" className="text-lg font-bold">
                                    Delete Student From This Meeting?
                                </h2>
                            </div>

                            <p className="text-sm text-gray-700">
                                You are about to permanently delete this student's attendance from one specific Zoom meeting:
                            </p>
                            <div className="my-3 space-y-2 rounded-lg bg-gray-50 p-3">
                                <div>
                                    <p className="text-xs text-gray-500">Student</p>
                                    <p className="font-semibold text-gray-900">{meetingStudentToDelete.student_name}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Meeting</p>
                                    <p className="font-semibold text-gray-900">{meetingStudentToDelete.meeting_topic}</p>
                                    <p className="text-xs text-gray-600">Meeting ID: {meetingStudentToDelete.meeting_id}</p>
                                </div>
                            </div>

                            <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-600">
                                <li>All join, leave and duration sessions for this student in this meeting will be deleted.</li>
                                <li>The student's records in all other meetings will remain safe.</li>
                                <li>This action is permanent and cannot be undone.</li>
                            </ul>

                            {deleteError && (
                                <p className="mb-3 rounded-md bg-red-50 p-2 text-sm text-red-700">
                                    {deleteError}
                                </p>
                            )}

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!deletingMeetingStudent) {
                                            setMeetingStudentToDelete(null);
                                            setDeleteError("");
                                        }
                                    }}
                                    disabled={deletingMeetingStudent}
                                    className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void deleteStudentFromMeeting()}
                                    disabled={deletingMeetingStudent}
                                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <Trash2 size={15} />
                                    {deletingMeetingStudent ? "Deleting..." : "Yes, Delete From This Meeting"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {studentToDelete && isSuperAdmin && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="zoom-global-delete-title"
                            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
                        >
                            <div className="mb-3 flex items-center gap-2 text-red-600">
                                <Trash2 size={21} />
                                <h2 id="zoom-global-delete-title" className="text-lg font-bold">
                                    Delete Student Permanently?
                                </h2>
                            </div>

                            <p className="text-sm text-gray-700">
                                You are about to permanently delete all Zoom attendance records for:
                            </p>
                            <p className="my-3 rounded-lg bg-gray-50 p-3 text-base font-semibold text-gray-900">
                                {studentToDelete.participant_name}
                            </p>

                            <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-600">
                                <li>All attendance sessions from every meeting will be deleted.</li>
                                <li>The student's live participant record will also be deleted.</li>
                                <li>All join, leave and duration records for this name will be removed.</li>
                                <li>This action is permanent and cannot be undone.</li>
                            </ul>

                            {deleteError && (
                                <p className="mb-3 rounded-md bg-red-50 p-2 text-sm text-red-700">
                                    {deleteError}
                                </p>
                            )}

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!deletingStudent) {
                                            setStudentToDelete(null);
                                            setDeleteError("");
                                        }
                                    }}
                                    disabled={deletingStudent}
                                    className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void deleteStudentGlobally()}
                                    disabled={deletingStudent}
                                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <Trash2 size={15} />
                                    {deletingStudent ? "Deleting..." : "Yes, Delete Everywhere"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* FOOTER */}
                <div className="text-right text-xs text-gray-400">
                    All times displayed in IST (UTC +05:30)
                </div>

            </div>
        </div>
    );
}