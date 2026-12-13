"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type ZoomParticipant = {
    id: number;
    meeting_id: string;
    participant_id: string;
    participant_name: string;
};

export default function ZoomParticipants() {
    const [participants, setParticipants] = useState<ZoomParticipant[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [isOpen, setIsOpen] = useState(true);
    

    const fetchParticipants = useCallback(async () => {
        const { data, error: fetchError } = await supabase
            .from("zoom_live_participants")
            .select("id, meeting_id, participant_id, participant_name")
            .order("participant_name", { ascending: true });

        if (fetchError) {
            console.error("ZOOM LIVE PARTICIPANTS ERROR:", fetchError);
            setError(fetchError.message || "Participants load nahi ho paaye.");
            setLoading(false);
            return;
        }

        setParticipants((data || []) as ZoomParticipant[]);
        setError("");
        
        setLoading(false);
    }, []);

    useEffect(() => {
        let isMounted = true;

        const load = async () => {
            if (!isMounted) return;
            await fetchParticipants();
        };

        void load();
        const intervalId = window.setInterval(() => {
            void load();
        }, 3000);

        return () => {
            isMounted = false;
            window.clearInterval(intervalId);
        };
    }, [fetchParticipants]);

    return (
        <section className="w-[200px] min-w-[190px] max-w-[30%] shrink-0 self-start overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            <button
                type="button"
                onClick={() => setIsOpen((value) => !value)}
                className="flex w-full items-center justify-between gap-2 bg-slate-900 px-2 py-2 text-left text-white"
                aria-expanded={isOpen}
            >
                <span className="flex min-w-0 items-center gap-2">
                    <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-300 opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-400" />
                    </span>
                    <span className="truncate text-xs font-semibold">Live Participants</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold">
                        {participants.length}
                    </span>
                    <span className="text-xs">{isOpen ? "−" : "+"}</span>
                </span>
            </button>

            {isOpen && (
                <div className="max-h-[calc(100vh-100px)] overflow-y-auto">


                    {loading ? (
                        <div className="px-4 py-6 text-center text-sm text-gray-500">
                            Loading participants...
                        </div>
                    ) : error ? (
                        <div className="px-4 py-4 text-sm text-red-600">
                            {error}
                        </div>
                    ) : participants.length === 0 ? (
                        <div className="px-4 py-6 text-center">
                            <p className="text-sm font-medium text-gray-700">No participants right now</p>
                            <p className="mt-1 text-xs text-gray-500">
                                Meeting join karte hi naam yahan dikh jayega.
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-gray-100">
                            {participants.map((participant) => (
                                <li
                                    key={`${participant.meeting_id}-${participant.participant_id}`}
                                    className="px-2 py-1"
                                >
                                    <p className="truncate text-sm font-medium text-gray-800">
                                        {participant.participant_name || "Unknown participant"}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}

                    
                </div>
            )}
        </section>
    );
}
