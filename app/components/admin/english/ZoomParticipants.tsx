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
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchParticipants = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("zoom_live_participants")
      .select("id, meeting_id, participant_id, participant_name")
      // Identity ID follows insertion order: earliest join stays at the top,
      // and newly joined participants are appended at the bottom.
      .order("id", { ascending: true });

    if (fetchError) {
      console.error("ZOOM LIVE PARTICIPANTS ERROR:", fetchError);
      setError(fetchError.message || "Participants load nahi ho paaye.");
      setLoading(false);
      return;
    }

    setParticipants((data || []) as ZoomParticipant[]);
    setError("");
    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  // Keep the Zoom account host out of the live student list and count.
  // This matches the host-name exclusion used in the attendance report.
  const visibleParticipants = participants.filter(
    (participant) =>
      participant.participant_name.trim().toLocaleLowerCase("en-IN") !==
      "english club indore"
  );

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
    <section className="relative z-10 w-[140px] min-w-[200px] max-w-[30vw] shrink-0 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-left text-white"
        aria-expanded={isOpen}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-300 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-400" />
          </span>
          <span className="truncate text-sm font-semibold">Zoom Live</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold">
            {visibleParticipants.length}
          </span>
          <span className="text-xs">{isOpen ? "−" : "+"}</span>
        </span>
      </button>

      {isOpen && (
        <div className="max-h-[42vh] overflow-y-auto">
          

          {loading ? (
            <div className="px-4 py-6 text-center text-sm text-gray-500">
              Loading participants...
            </div>
          ) : error ? (
            <div className="px-4 py-4 text-sm text-red-600">
              {error}
            </div>
          ) : visibleParticipants.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <p className="text-sm font-medium text-gray-700">No participants right now</p>
              
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {visibleParticipants.map((participant, index) => (
                <li
                  key={`${participant.meeting_id}-${participant.participant_id}`}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-800">
                      {participant.participant_name || "Unknown participant"}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-green-600">
                      In meeting
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

         
        </div>
      )}
    </section>
  );
}
