
"use client";

import { useEffect, useState, type WheelEvent } from "react";
import { createPortal } from "react-dom";
import {
    Film,
    Image as ImageIcon,
    Volume2,
    Monitor,
    X,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

type MemeType = "image" | "video" | "audio";

type ReactionMeme = {
    id: string;
    name: string;
    media_type: MemeType;
    image_path: string | null;
    video_path: string | null;
    sound_path: string | null;
    thumbnail_path: string | null;
    sort_order: number | null;
};

export default function MemePanel({
    onSelectMeme,
}: {
    onSelectMeme: (meme: any) => void;
}) {
    const [memes, setMemes] = useState<ReactionMeme[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAllMemes, setShowAllMemes] = useState(false);

    useEffect(() => {
        fetchMemes();
    }, []);

    // Close popup with Escape and lock background scrolling
    useEffect(() => {
        if (!showAllMemes) return;

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setShowAllMemes(false);
            }
        };

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        window.addEventListener("keydown", handleEscape);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", handleEscape);
        };
    }, [showAllMemes]);

    const fetchMemes = async () => {
        setLoading(true);

        const { data, error } = await supabase
            .from("reaction_memes")
            .select(
                "id, name, media_type, image_path, video_path, sound_path, thumbnail_path, sort_order"
            )
            .order("sort_order", { ascending: true });

        if (error) {
            console.error("Reaction memes load error:", error);
            setMemes([]);
            setLoading(false);
            return;
        }

        setMemes((data || []) as ReactionMeme[]);
        setLoading(false);
    };

    const getMediaPath = (meme: ReactionMeme) => {
        if (meme.media_type === "image") {
            return meme.image_path || "";
        }

        if (meme.media_type === "video") {
            return meme.video_path || "";
        }

        return meme.sound_path || "";
    };

    const getPublicUrl = (path: string) => {
        if (!path) return "";

        if (
            path.startsWith("http://") ||
            path.startsWith("https://")
        ) {
            return path;
        }

        const cleanPath = path.startsWith("memes/")
            ? path.substring("memes/".length)
            : path;

        const { data } = supabase.storage
            .from("memes")
            .getPublicUrl(cleanPath);

        return data.publicUrl;
    };

    const handleMemeWheel = (event: WheelEvent<HTMLDivElement>) => {
        event.currentTarget.scrollLeft += event.deltaY;
    };

    const handleSelectMeme = (meme: ReactionMeme) => {
        const mediaPath = getMediaPath(meme);
        const mediaUrl = getPublicUrl(mediaPath);

        if (!mediaUrl) return;

        onSelectMeme({
            ...meme,
            mediaUrl,
            toggle: true,
        });

        setShowAllMemes(false);
    };

    const renderPreview = (meme: ReactionMeme) => {
        const mediaPath = getMediaPath(meme);
        const mediaUrl = getPublicUrl(mediaPath);

        if (!mediaUrl) {
            return (
                <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                    No Preview
                </div>
            );
        }

        if (meme.media_type === "image") {
            return (
                <img
                    src={mediaUrl}
                    alt={meme.name}
                    className="w-full h-full object-contain"
                />
            );
        }

        if (meme.media_type === "video") {
            const thumbnailUrl = getPublicUrl(meme.thumbnail_path || "");

            if (thumbnailUrl) {
                return (
                    <img
                        src={thumbnailUrl}
                        alt={meme.name}
                        className="w-full h-full object-contain"
                    />
                );
            }

            return (
                <video
                    src={mediaUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain pointer-events-none"
                />
            );
        }

        return (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-1">
                <div className="text-2xl">🔊</div>

                <audio
                    src={mediaUrl}
                    controls
                    preload="metadata"
                    className="w-full h-8"
                />
            </div>
        );
    };

    const renderMemeTypeIcon = (meme: ReactionMeme) => (
        <div
            className={`
                absolute bottom-1 right-1
                w-6 h-6 rounded-full
                text-white flex items-center justify-center shadow
                ${meme.media_type === "video"
                    ? "bg-red-600"
                    : meme.media_type === "image"
                        ? "bg-blue-600"
                        : "bg-green-600"
                }
            `}
        >
            {meme.media_type === "video" && (
                <Film size={14} strokeWidth={2.5} />
            )}

            {meme.media_type === "image" && (
                <ImageIcon size={14} strokeWidth={2.5} />
            )}

            {meme.media_type === "audio" && (
                <Volume2 size={14} strokeWidth={2.5} />
            )}
        </div>
    );

    const allMemesPopup =
        showAllMemes && typeof document !== "undefined"
            ? createPortal(
                <div
                    className="fixed inset-0 z-[99999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
                    onClick={() => setShowAllMemes(false)}
                >
                    <div
                        className="relative w-full max-w-[50vw] max-h-[50vh] translate-x-[60px] -translate-y-[65px] bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {/* Popup Header */}
                        <div className="shrink-0 flex items-center justify-between px-4 py-1.5 border-b bg-gray-50">
                            <h2 className="text-base font-bold text-gray-800">
                                Reaction Memes ({memes.length})
                            </h2>

                            <button
                                type="button"
                                onClick={() => setShowAllMemes(false)}
                                className="w-8 h-8 flex items-center justify-center rounded-full bg-red-100 text-red-600 hover:bg-red-600 hover:text-white transition"
                                title="Close"
                                aria-label="Close memes popup"
                            >
                                <X size={21} />
                            </button>
                        </div>

                        {/* All Memes */}
                        <div className="flex-1 min-h-0 overflow-y-auto p-4">
                            {loading ? (
                                <div className="py-16 text-center text-gray-400">
                                    Loading memes...
                                </div>
                            ) : memes.length === 0 ? (
                                <div className="py-16 text-center text-gray-400">
                                    No Reaction Memes
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                    {memes.map((meme) => (
                                        <div
                                            key={meme.id}
                                            className="min-w-0"
                                        >
                                            <div
                                                className="relative h-[85px] bg-transparent rounded-lg overflow-hidden cursor-pointer hover:ring-2 hover:ring-blue-500 transition"
                                                title={meme.name}
                                                onClick={() => handleSelectMeme(meme)}
                                            >
                                                {renderPreview(meme)}
                                                {renderMemeTypeIcon(meme)}
                                            </div>

                                           
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>


                    </div>
                </div>,
                document.body
            )
            : null;

    return (
        <>
            <div
                className="
                    relative
                    w-[25cm]
                    h-[112px]
                    shrink-0
                    bg-white
                    border
                    shadow
                    flex
                    flex-col
                    overflow-hidden
                "
            >
                {/* Monitor Button */}
                <button
                    type="button"
                    onClick={() => setShowAllMemes(true)}
                    className="
                        absolute top-1 right-1 z-20
                        w-8 h-8
                        flex items-center justify-center
                        rounded-md
                        bg-white/95
                        border border-gray-300
                        text-gray-700
                        shadow
                        hover:bg-blue-600
                        hover:text-white
                        hover:border-blue-600
                        transition
                    "
                    title="Show all memes"
                    aria-label="Show all memes"
                >
                    <Monitor size={18} />
                </button>

                {/* Content */}
                <div
                    className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden p-2"
                    onWheel={handleMemeWheel}
                >
                    {loading ? (
                        <div className="h-full flex items-center justify-center text-sm text-gray-400">
                            Loading...
                        </div>
                    ) : memes.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-sm text-gray-400">
                            No Reaction Memes
                        </div>
                    ) : (
                        <div className="flex w-max h-full gap-2">
                            {memes.map((meme) => (
                                <div
                                    key={meme.id}
                                    className="w-[180px] h-full shrink-0 overflow-hidden"
                                >
                                    <div
                                        className="relative h-[88px] bg-gray-50 cursor-pointer hover:ring-2 hover:ring-blue-400"
                                        title={meme.name}
                                        onClick={() => handleSelectMeme(meme)}
                                    >
                                        {renderPreview(meme)}
                                        {renderMemeTypeIcon(meme)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {allMemesPopup}
        </>
    );
}
