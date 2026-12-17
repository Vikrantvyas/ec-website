"use client";

import {
    useState,
    useEffect,
    useRef,
    forwardRef,
    useImperativeHandle,
} from "react";
import { supabase } from "@/lib/supabaseClient";
const shuffleArray = (arr: any[]) => {
    const result = [...arr];

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
};

const shuffleByDay = (arr: any[]) => {
    const groups = new Map<string, any[]>();

    arr.forEach((item: any) => {
        const groupId = String(
            item.day_id || item.topic_id || "unknown"
        );

        if (!groups.has(groupId)) {
            groups.set(groupId, []);
        }

        groups.get(groupId)!.push(item);
    });

    const groupKeys = shuffleArray(Array.from(groups.keys()));

    const shuffledGroups = groupKeys.map(key =>
        shuffleArray(groups.get(key) || [])
    );

    const result: any[] = [];

    const maxLength = Math.max(
        0,
        ...shuffledGroups.map(group => group.length)
    );

    for (let i = 0; i < maxLength; i++) {
        shuffledGroups.forEach(group => {
            if (group[i]) {
                result.push(group[i]);
            }
        });
    }

    return result;
};
const getConversationFontSize = (text: string) => {
    const length = text?.length || 0;

    if (length <= 20) return "clamp(13px, 1.45cqw, 18px)";
    if (length <= 30) return "clamp(12px, 1.30cqw, 17px)";
    if (length <= 42) return "clamp(11px, 1.15cqw, 15px)";
    return "clamp(10px, 1.00cqw, 14px)";
};
const VocabularyPlayer = forwardRef<any, any>((props, ref) => {

    const {
        data,
        random,
        showAll,
        setShowAll,
        compact,
        onCurrentIndexChange,
        highlightIndex,
        setHighlightIndex,
        isConversation,
        conversationImageUrl,
        conversationMobileImageUrl,
        isImageExplanation,
        isMCQ,
        onMcqCorrect,
        onMcqWrong,
    } = props;
    const conversationData = (data || []).map((item: any) => ({
        ...item,

        hindi1: item.question_text || "",
        english1: item.question_english || "",

        hindi2: item.question_hindi_2 || "",
        english2: item.question_english_2 || "",

        hindi3: item.answer_hindi_3 || "",
        english3: item.answer_english_3 || "",

        hindi4: item.answer_hindi_4 || "",
        english4: item.answer_english_4 || "",
    }));
    const imageExplanationData = (data || []).map((item: any) => ({
        ...item,
        hindiQuestion: item.hindi_question || "",
        englishQuestion: item.english_question || "",
        hindiAnswer: item.hindi_answer || "",
        englishAnswer: item.english_answer || "",
    }));
    const [currentIndex, setCurrentIndex] = useState(-1);

    const [showAllPrevEnglish, setShowAllPrevEnglish] = useState(true);
    const [showEnglish, setShowEnglish] = useState(false);
    const [switchLanguageMode, setSwitchLanguageMode] = useState(false);
    const updateCurrentIndex = (index: number) => {
        setCurrentIndex(index);
        setMcqAnswered(false);
        onCurrentIndexChange?.(index);
    };
    const [revealedAnswers, setRevealedAnswers] = useState<number[]>([]);
    const [conversationStep, setConversationStep] = useState(-1);
    const [imageExplanationStep, setImageExplanationStep] = useState(-1);
    const [imageExplanationUrl, setImageExplanationUrl] = useState("");
    const [list, setList] = useState<any[]>([]);

    const currentConversationItem =
        list[currentIndex] || conversationData[currentIndex];
    const [marks, setMarks] = useState<{ [key: number]: string }>({});
    const [mcqAnswered, setMcqAnswered] = useState(false);
    const [mcqSelectedOption, setMcqSelectedOption] = useState("");
    const [mcqOptionOrder, setMcqOptionOrder] = useState<string[]>([]);
    const switchLanguage = () => {
        setSwitchLanguageMode(prev => !prev);
        setShowEnglish(false);
        setRevealedAnswers([]);
        updateCurrentIndex(-1);
    };

    const scrollRef = useRef<HTMLDivElement>(null);
    const preserveEnglishAfterTopicAdd = useRef(false);

    const safeData = data || [];

    // =========================================================
    // =========================================================
    // RESET ON DATA CHANGE
    // =========================================================

    useEffect(() => {
        const newList = isImageExplanation
            ? (random
                ? shuffleArray(imageExplanationData)
                : imageExplanationData)
            : isConversation
                ? (random
                    ? shuffleArray(conversationData)
                    : conversationData)
                : (random
                    ? shuffleArray(safeData)
                    : safeData);

        const oldLength = list.length;
        const newLength = newList.length;

        const oldIds = new Set(
            list.map((item: any) => item.id)
        );

        const newIds = new Set(
            newList.map((item: any) => item.id)
        );

        const isRandomChange =
            oldLength > 0 &&
            list.length === newList.length &&
            list.some(
                (item: any, index: number) =>
                    item.id !== newList[index]?.id
            );

        const isTopicChange =
            oldLength > 0 &&
            newLength > 0 &&
            newList.some(
                (item: any) => oldIds.has(item.id)
            );

        // =========================================================
        // RANDOM CHANGE
        // =========================================================
        if (isRandomChange) {

            // Show All में सिर्फ order बदलेगा।
            // सभी sentences visible रहेंगे।
            if (showAll) {
                setList(newList);
                setCurrentIndex(newLength - 1);
                setShowAllPrevEnglish(true);
            } else {

                // अभी जितने sentences visible हैं,
                // उतने ही visible रखें।
                const visibleCount =
                    currentIndex < 0
                        ? 0
                        : currentIndex + 1;

                const visibleIds = new Set(
                    list
                        .slice(0, visibleCount)
                        .map((item: any) => item.id)
                );

                // पहले पुराने visible sentences को random order में रखें।
                const visibleItems = newList.filter(
                    (item: any) => visibleIds.has(item.id)
                );

                // बाकी sentences उसके बाद रखें।
                const hiddenItems = newList.filter(
                    (item: any) => !visibleIds.has(item.id)
                );

                const randomList = [
                    ...visibleItems,
                    ...hiddenItems,
                ];

                setList(randomList);

                setCurrentIndex(
                    visibleCount > 0
                        ? visibleCount - 1
                        : -1
                );

                // पहले से दिखाई जा चुकी English को ID से preserve करें।
                setRevealedAnswers((prev) => {
                    const revealedIds = new Set(
                        prev
                            .filter((index: number) => list[index])
                            .map((index: number) => list[index].id)
                    );

                    return randomList
                        .map((item: any, index: number) =>
                            revealedIds.has(item.id)
                                ? index
                                : -1
                        )
                        .filter(
                            (index: number) => index !== -1
                        );
                });
            }

            setConversationStep(-1);
            setImageExplanationStep(-1);
            setMarks({});
            setMcqAnswered(false);

            return;
        }

        // =========================================================
        // TOPIC CHANGE
        // =========================================================
        if (isTopicChange) {

            // पुराने sentences को उनकी current order में रखें।
            // नए sentences को उसके बाद random order में रखें।
            const existingItems = list.filter(
                (item: any) => newIds.has(item.id)
            );

            const addedItems = newList.filter(
                (item: any) => !oldIds.has(item.id)
            );

            const topicList = [
                ...existingItems,
                ...shuffleArray(addedItems),
            ];

            // -----------------------------------------------------
            // Show All ON + नया Topic
            // -----------------------------------------------------
            if (showAll && newLength > oldLength) {

                // नया topic तुरंत visible नहीं होगा।
                // पुराने सारे sentences visible रहेंगे।
                setShowAll?.(false);

                setCurrentIndex(
                    oldLength > 0
                        ? oldLength - 1
                        : -1
                );

                // पुराने सभी sentences का English preserve करें।
                setRevealedAnswers(
                    Array.from(
                        { length: oldLength },
                        (_, index) => index
                    )
                );

            } else {

                // जितने sentences पहले visible थे,
                // उतने ही visible रखें।
                const visibleCount =
                    currentIndex < 0
                        ? 0
                        : Math.min(
                            currentIndex + 1,
                            topicList.length
                        );

                setCurrentIndex(
                    visibleCount > 0
                        ? visibleCount - 1
                        : -1
                );

                // पहले से revealed English को ID से preserve करें।
                setRevealedAnswers((prev) => {
                    const revealedIds = new Set(
                        prev
                            .filter((index: number) => list[index])
                            .map((index: number) => list[index].id)
                    );

                    return topicList
                        .map((item: any, index: number) =>
                            revealedIds.has(item.id)
                                ? index
                                : -1
                        )
                        .filter(
                            (index: number) => index !== -1
                        );
                });
            }

            setList(topicList);

            // अगला Show All effect English को clear न करे।
            preserveEnglishAfterTopicAdd.current = true;

            setConversationStep(-1);
            setImageExplanationStep(-1);
            setMarks({});

            return;
        }

        // =========================================================
        // COMPLETELY NEW DATA / COURSE
        // =========================================================

        setList(newList);
        setCurrentIndex(-1);
        setShowEnglish(false);
        setRevealedAnswers([]);
        setShowAllPrevEnglish(true);

        setConversationStep(-1);
        setImageExplanationStep(-1);
        setMarks({});

    }, [data, random]);

    useEffect(() => {
        if (!isMCQ || currentIndex < 0 || !list[currentIndex]) {
            setMcqOptionOrder([]);
            return;
        }

        setMcqOptionOrder(
            shuffleArray(["A", "B", "C", "D"])
        );
    }, [isMCQ, currentIndex, list]);
    // =========================================================
    // SHOW ALL / HIDE ALL
    // =========================================================

    useEffect(() => {
        // Topic add होने के बाद:
        // पुराने visible sentences और उनके English को
        // बिल्कुल preserve रखना है।
        if (preserveEnglishAfterTopicAdd.current) {
            preserveEnglishAfterTopicAdd.current = false;
            setShowAllPrevEnglish(true);
            return;
        }

        // Show All
        if (showAll) {
            updateCurrentIndex(list.length - 1);
            setShowAllPrevEnglish(true);
            return;
        }

        // Normal Hide All
        updateCurrentIndex(-1);
        setShowEnglish(false);
        setRevealedAnswers([]);
        setShowAllPrevEnglish(true);

    }, [showAll, list.length]);


    const imageExplanationDisplayUrl =
        isImageExplanation
            ? conversationMobileImageUrl || conversationImageUrl || ""
            : "";
    // =========================================================
    // NORMAL NEXT
    //
    // Hindi → English
    // English → Next Hindi
    // =========================================================
    console.log("CONVERSATION DEBUG", {
        isConversation,
        currentIndex,
        conversationStep,
        currentItem: conversationData[currentIndex],
    });
    const handleMcqNext = () => {

        if (currentIndex < 0) {
            updateCurrentIndex(0);
            return;
        }

        if (currentIndex < list.length - 1) {
            updateCurrentIndex(currentIndex + 1);
            return;
        }
    }; const handleNext = () => {

        if (isMCQ) {
            handleMcqNext();
            return;
        }

        if (isImageExplanation) {
            // SHOW ALL → Prev के बाद Next से sentence वापस दिखाएँ
            if (showAll) {
                if (currentIndex < list.length - 1) {
                    updateCurrentIndex(currentIndex + 1);
                }

                return;
            }



            // First Next → first Hindi
            if (currentIndex === -1) {
                updateCurrentIndex(0);
                setImageExplanationStep(0);
                return;
            }

            // Hindi Question → English Question
            if (imageExplanationStep < 3) {
                setImageExplanationStep((prev) => prev + 1);
                return;
            }

            // English Answer → Next Image/Question
            if (currentIndex < list.length - 1) {
                updateCurrentIndex(currentIndex + 1);
                setImageExplanationStep(0);
            }

            return;
        }
        if (isConversation) {
            if (showAll) return;

            // First Next → Arjun Hindi
            if (currentIndex === -1) {
                updateCurrentIndex(0);
                setConversationStep(0);
                return;
            }

            // Same question: move through all 8 dialogue steps
            if (conversationStep < 7) {
                setConversationStep((prev) => prev + 1);
                return;
            }

            // 8 steps complete → next question
            if (currentIndex < list.length - 1) {
                updateCurrentIndex(currentIndex + 1);
                setConversationStep(0);
            }

            return;
        }


        // SHOW ALL → Next से एक-एक sentence वापस दिखाएँ
        if (showAll) {

            // Show All के बाद Prev करने पर
            // current sentence का English hidden रहता है।
            // पहला Next केवल उसी sentence का English दिखाएगा।
            if (!showAllPrevEnglish) {
                setShowAllPrevEnglish(true);
                return;
            }

            // उसके बाद Next केवल अगला sentence दिखाएगा।
            if (currentIndex < list.length - 1) {
                updateCurrentIndex(currentIndex + 1);
                setShowAllPrevEnglish(false);
            }

            return;
        }

        // NORMAL COURSE

        // NORMAL COURSE

        // NORMAL COURSE

        // First Next
        if (currentIndex === -1) {
            updateCurrentIndex(0);
            setShowEnglish(switchLanguageMode);
            return;
        }

        // SWITCH MODE
        // English → Hindi → Next English
        if (switchLanguageMode) {

            // English visible → Hindi reveal
            if (showEnglish) {
                setShowEnglish(false);
                setRevealedAnswers(prev =>
                    prev.includes(currentIndex)
                        ? prev
                        : [...prev, currentIndex]
                );
                return;
            }

            // Hindi visible → next sentence English
            if (currentIndex < list.length - 1) {
                updateCurrentIndex(currentIndex + 1);
                setShowEnglish(true);
            }

            return;
        }

        // NORMAL MODE
        // Hindi → English → Next Hindi
        if (!showEnglish) {
            setShowEnglish(true);
            setRevealedAnswers(prev =>
                prev.includes(currentIndex)
                    ? prev
                    : [...prev, currentIndex]
            );
            return;
        }

        // English visible → next sentence Hindi
        if (currentIndex < list.length - 1) {
            updateCurrentIndex(currentIndex + 1);
            setShowEnglish(false);
        }
    };
    // =========================================================
    // SCORE NAVIGATION
    //
    // +1 / 0 / -1 के बाद:
    //
    // Current Hindi
    //      ↓
    // Current English + Next Hindi
    //
    // अगली बार:
    //
    // Current English + Next Hindi
    //      ↓
    // Next English + Next Hindi
    // =========================================================

    const handleScoreNext = () => {

        if (showAll) return;

        // अगर अभी कोई question शुरू ही नहीं हुआ है,
        // तो पहला Hindi question दिखाएँ।
        if (currentIndex === -1) {

            updateCurrentIndex(0);
            setShowEnglish(false);

            return;
        }

        // Current answer reveal करें
        setRevealedAnswers((prev) => {

            if (prev.includes(currentIndex)) {
                return prev;
            }

            return [...prev, currentIndex];

        });

        // अगर current question आखिरी है,
        // तो सिर्फ उसका English दिखाएँ।
        if (currentIndex >= list.length - 1) {

            setShowEnglish(true);

            return;
        }

        // Current answer के साथ अगला Hindi question दिखाएँ।
        updateCurrentIndex(currentIndex + 1);
        setShowEnglish(false);

    };


    // =========================================================
    // PREVIOUS
    // =========================================================

    // =========================================================
    // PREVIOUS
    // Reverse of NEXT
    // =========================================================

    const handlePrev = () => {
        if (isImageExplanation) {
            if (currentIndex === -1) return;

            if (imageExplanationStep > 0) {
                setImageExplanationStep((prev) => prev - 1);
                return;
            }

            if (currentIndex > 0) {
                updateCurrentIndex(currentIndex - 1);
                setImageExplanationStep(3);
                return;
            }

            updateCurrentIndex(-1);
            setImageExplanationStep(-1);
            return;
        }

        if (isConversation) {
            if (currentIndex === -1) return;

            if (conversationStep > 0) {
                setConversationStep((prev) => prev - 1);
                return;
            }

            if (currentIndex > 0) {
                updateCurrentIndex(currentIndex - 1);
                setConversationStep(7);
                return;
            }

            updateCurrentIndex(-1);
            setConversationStep(-1);
            return;
        }

        // SHOW ALL → एक-एक sentence hide करें
        if (showAll) {
            if (currentIndex <= 0) {
                setShowAll?.(false);
                updateCurrentIndex(-1);
                setShowEnglish(false);
                setRevealedAnswers([]);
                return;
            }

            const newIndex = currentIndex - 1;

            updateCurrentIndex(newIndex);

            setShowAllPrevEnglish(false);

            setRevealedAnswers(
                list
                    .slice(0, newIndex + 1)
                    .map((_, index) => index)
            );

            return;
        }


        // NORMAL COURSE
        if (currentIndex === -1) return;

        if (showEnglish) {
            setShowEnglish(false);

            setRevealedAnswers((prev) =>
                prev.filter((i) => i !== currentIndex)
            );

            return;
        }

        if (currentIndex > 0) {
            const prevIndex = currentIndex - 1;

            updateCurrentIndex(prevIndex);
            setShowEnglish(true);

            setRevealedAnswers((prev) =>
                prev.filter((i) => i <= prevIndex)
            );

            return;
        }

        updateCurrentIndex(-1);
    };

    // =========================================================
    // MARK CORRECT
    // =========================================================

    const markCorrect = () => {

        // अगर question शुरू नहीं हुआ है,
        // तो पहला Hindi question दिखाएँ।
        if (currentIndex < 0) {

            handleScoreNext();

            return;
        }

        setMarks((prev) => ({
            ...prev,
            [currentIndex]: "correct",
        }));

        handleScoreNext();

    };


    // =========================================================
    // MARK WRONG / PASS
    // =========================================================

    const markWrong = () => {

        // अगर question शुरू नहीं हुआ है,
        // तो पहला Hindi question दिखाएँ।
        if (currentIndex < 0) {

            handleScoreNext();

            return;
        }

        setMarks((prev) => ({
            ...prev,
            [currentIndex]: "wrong",
        }));

        handleScoreNext();

    };

    const handleMcqOptionClick = (selectedOption: string) => {

        if (mcqAnswered) return;

        setMcqSelectedOption(selectedOption);
        setMcqAnswered(true);

        const correctOption = list[currentIndex]?.correct_option;

        if (selectedOption === correctOption) {
            onMcqCorrect?.();
        } else {
            onMcqWrong?.();
        }

        setTimeout(() => {
            if (currentIndex < list.length - 1) {
                updateCurrentIndex(currentIndex + 1);
            }
        }, 2000);

    };
    // =========================================================
    // RESET
    // =========================================================
    const restartForStudent = () => {
    let newList = isImageExplanation
        ? (random
            ? shuffleArray(imageExplanationData)
            : [...imageExplanationData])
        : isConversation
            ? (random
                ? shuffleArray(conversationData)
                : [...conversationData])
            : (random
                ? shuffleArray(safeData)
                : [...safeData]);
        // अगर नई random order गलती से पिछली order जैसी हो,
        // तो order को निश्चित रूप से बदल दें।
        if (random && newList.length > 1) {
            const currentOrder = list
                .map((item: any) => item.id)
                .join("|");

            const newOrder = newList
                .map((item: any) => item.id)
                .join("|");

            if (currentOrder === newOrder) {
                newList = [
                    ...newList.slice(1),
                    newList[0],
                ];
            }
        }

        setList(newList);
        updateCurrentIndex(-1);
        setShowEnglish(false);
        setRevealedAnswers([]);
        setShowAllPrevEnglish(true);
        setConversationStep(-1);
        setImageExplanationStep(-1);
        setMarks({});
        setMcqAnswered(false);
        setMcqSelectedOption("");
    };
    const handleReset = () => {

        updateCurrentIndex(-1);
        setImageExplanationStep(-1);

        setConversationStep(-1);
        setShowEnglish(false);
        setRevealedAnswers([]);
        setMarks({});
        setMcqAnswered(false);
        setMcqSelectedOption("");

    };


    // =========================================================
    // EXPOSE METHODS
    // =========================================================

    useImperativeHandle(ref, () => ({

        next: handleNext,
        prev: handlePrev,
        reset: handleReset,
        restartForStudent,
        switchLanguage,
        markCorrect,
        markWrong,

    }));

    /*
    SHOW ALL:
    All sentences.
    
    NORMAL:
    All sentences shown so far.
    
    COMPACT:
    All sentences shown so far,
    but the latest sentence is automatically
    brought into view.
    */

    const visible =
        showAll
            ? list.slice(0, currentIndex + 1)
            : currentIndex === -1
                ? []
                : list.slice(0, currentIndex + 1);


    // =========================================================
    // AUTO MOVE TO CURRENT SENTENCE
    // =========================================================

    useEffect(() => {

        if (!compact || currentIndex < 0) {
            return;
        }

        const container = scrollRef.current;

        if (!container) {
            return;
        }

        requestAnimationFrame(() => {

            const targetIndex = showAll
                ? visible.length - 1
                : currentIndex;

            const currentRow = container.children[
                targetIndex
            ] as HTMLElement | undefined;

            if (!currentRow) {
                return;
            }

            currentRow.scrollIntoView({
                block: "nearest",
                behavior: "auto",
            });

        });

    }, [
        currentIndex,
        compact,
        showAll,
        visible.length,
        showEnglish,
    ]);


    // =========================================================
    // UI
    // =========================================================

    return (

        <div className="flex flex-col h-full min-h-0">
            {isMCQ ? (
                <div
                    className="flex-1 min-h-0 overflow-y-auto bg-white p-6 @container"
                >
                    {list.length > 0 && currentIndex >= 0 ? (
                        <div className="max-w-5xl mx-auto">

                            {/* Question */}
                            <div className="text-xl font-semibold text-gray-800 mb-5">
                                <span className="mr-3">
                                    {currentIndex + 1}.
                                </span>
                                {list[currentIndex]?.question || ""}
                            </div>

                            <div className="grid grid-cols-1 @[600px]:grid-cols-2 gap-3">

                                {mcqOptionOrder.map((originalLetter) => {

                                    const optionMap: any = {
                                        A: list[currentIndex]?.option_a,
                                        B: list[currentIndex]?.option_b,
                                        C: list[currentIndex]?.option_c,
                                        D: list[currentIndex]?.option_d,
                                    };

                                    const isCorrect =
                                        mcqAnswered &&
                                        originalLetter === list[currentIndex]?.correct_option;

                                    return (
                                        <div
                                            key={originalLetter}
                                            onClick={() => handleMcqOptionClick(originalLetter)}
                                            className={`border-2 rounded-xl p-3 text-base cursor-pointer transition-colors ${isCorrect
                                                ? "border-green-500 bg-green-100"
                                                : mcqAnswered &&
                                                    originalLetter === mcqSelectedOption
                                                    ? "border-red-500 bg-red-100"
                                                    : "border-gray-300 bg-gray-50 hover:bg-gray-100"
                                                }`}
                                        >
                                            <span className="font-bold mr-3">
                                                {String.fromCharCode(
                                                    65 + mcqOptionOrder.indexOf(originalLetter)
                                                )}.
                                            </span>

                                            {optionMap[originalLetter]}
                                        </div>
                                    );
                                })}

                            </div>

                        </div>
                    ) : (
                        <div className="flex h-full items-center justify-center text-gray-400 text-xl">
                            Press "Next" to start
                        </div>
                    )}
                </div>
            ) : isImageExplanation ? (

                <div className="flex-1 min-h-0 flex flex-col">
                    {imageExplanationData.length > 0 && (
                        <div className="relative flex-1 min-h-0 overflow-hidden bg-white">
                            <picture>
                                <source
                                    media="(max-width: 767px)"
                                    srcSet={conversationMobileImageUrl || conversationImageUrl}
                                />

                                {conversationImageUrl ? (
                                    <img
                                        src={conversationImageUrl}
                                        alt="Image Explanation"
                                        className="absolute inset-0 w-full h-full object-contain"
                                    />
                                ) : (
                                    <div className="absolute inset-0 flex items-center justify-center text-red-600 font-bold">
                                        Image नहीं मिली
                                    </div>
                                )}
                            </picture>

                            {imageExplanationStep >= 0 && (
                                <div className="absolute bottom-0 left-0 right-0 bg-white/95 p-4">
                                    <div className="grid grid-cols-2 grid-rows-2 gap-x-8 gap-y-2">

                                        {/* Question Row */}
                                        <div className="text-base leading-[1.25rem] font-normal text-red-600 text-left">
                                            {list[currentIndex]?.hindiQuestion || ""}
                                        </div>

                                        <div className="text-base leading-[1.25rem] font-normal text-green-600 text-left">
                                            {imageExplanationStep >= 1
                                                ? list[currentIndex]?.englishQuestion || ""
                                                : ""}
                                        </div>

                                        {/* Answer Row */}
                                        <div className="text-base leading-[1.25rem] font-normal text-red-600 text-left">
                                            {imageExplanationStep >= 2
                                                ? list[currentIndex]?.hindiAnswer || ""
                                                : ""}
                                        </div>

                                        <div className="text-base leading-[1.25rem] font-normal text-green-600 text-left">
                                            {imageExplanationStep >= 3
                                                ? list[currentIndex]?.englishAnswer || ""
                                                : ""}
                                        </div>

                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            ) : isConversation ? (

                <div className="flex-1 min-h-0 flex flex-col" >

                    {
                        conversationData.length > 0 && (
                            <>

                                {/* Fixed Conversation Image */}
                                <div
                                    className="relative flex-1 min-h-0 overflow-hidden bg-white"
                                    style={{ containerType: "inline-size" }}
                                >

                                    <picture>
                                        <source
                                            media="(max-width: 767px)"
                                            srcSet={conversationMobileImageUrl || conversationImageUrl}
                                        />

                                        {conversationImageUrl ? (
                                            <img
                                                src={conversationImageUrl}
                                                alt="Conversation"
                                                className="absolute inset-0 w-full h-full object-contain"
                                            />
                                        ) : (
                                            <div className="absolute inset-0 flex items-center justify-center text-red-600 font-bold">
                                                Conversation Image URL नहीं मिला
                                            </div>
                                        )}
                                    </picture>

                                    {/* Arjun */}
                                    <div className="absolute left-[16%] top-[2%] w-[22%] h-[13%] flex items-start justify-start text-left px-2 pt-2">
                                        {conversationStep >= 0 && (
                                            <div className="w-full text-sm md:text-sm font-normal leading-tight text-left whitespace-nowrap">
                                                <div className="text-red-600">
                                                    {currentConversationItem?.hindi1 || ""}
                                                </div>

                                                {conversationStep >= 1 && (
                                                    <div className="text-green-600">
                                                        {currentConversationItem?.english1 || ""}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Meera */}
                                    <div className="absolute left-[52%] top-[2%] w-[22%] h-[13%] flex items-start justify-start text-left px-2 pt-2">
                                        {conversationStep >= 2 && (
                                            <div className="w-full text-sm md:text-sm font-normal leading-tight text-left whitespace-nowrap">
                                                <div className="text-red-600">
                                                    {currentConversationItem?.hindi2 || ""}
                                                </div>

                                                {conversationStep >= 3 && (
                                                    <div className="text-green-600">
                                                        {currentConversationItem?.english2 || ""}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Rohan */}
                                    <div className="absolute left-[16%] top-[51%] w-[28%] h-[13%] flex items-start justify-start text-left px-2 pt-2">
                                        {conversationStep >= 4 && (
                                            <div className="w-full text-sm md:text-sm font-normal leading-tight text-left whitespace-nowrap">
                                                <div className="text-red-600">
                                                    {currentConversationItem?.hindi3 || ""}
                                                </div>

                                                {conversationStep >= 5 && (
                                                    <div className="text-green-600">
                                                        {currentConversationItem?.english3 || ""}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Meera Final */}
                                    <div className="absolute left-[52%] top-[51%] w-[28%] h-[13%] flex items-start justify-start text-left px-2 pt-2">
                                        {conversationStep >= 6 && (
                                            <div className="w-full text-sm md:text-sm font-normal leading-tight text-left whitespace-nowrap">
                                                <div className="text-red-600">
                                                    {currentConversationItem?.hindi4 || ""}
                                                </div>

                                                {conversationStep >= 7 && (
                                                    <div className="text-green-600">
                                                        {currentConversationItem?.english4 || ""}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                </div>
                            </>
                        )
                    }

                </div>
            ) : (
                <div
                    ref={scrollRef}
                    className="flex-1 min-h-0 overflow-y-auto space-y-2 p-2"
                >

                    {visible.map((item: any, i: number) => {

                        const isVocabulary =
                            item.hindi !== undefined;

                        const sentenceText =
                            item.sentence?.replace(/^\d+\.\s*/, "") || "";

                        const hindi =
                            isVocabulary
                                ? item.hindi
                                : sentenceText.split(" - ")[0];

                        const english =
                            isVocabulary
                                ? item.english
                                : sentenceText
                                    .split(" - ")
                                    .slice(1)
                                    .join(" - ");

                        return (

                            <div
                                key={item.id}

                                onClick={() => {

                                    if (!setHighlightIndex) {
                                        return;
                                    }

                                    setHighlightIndex(
                                        (prev: number | null) =>
                                            prev === i
                                                ? null
                                                : i
                                    );

                                }}

                                className={`flex text-base cursor-pointer hover:bg-yellow-200 transition-colors ${highlightIndex === i
                                    ? "bg-blue-100"
                                    : marks[i] === "correct"
                                        ? "bg-green-200"
                                        : marks[i] === "wrong"
                                            ? "bg-red-200"
                                            : i === currentIndex && !showAll
                                                ? "bg-yellow-100"
                                                : ""
                                    }`}
                            >

                                <div className="w-10">
                                    {i + 1}.
                                </div>

                                {switchLanguageMode ? (
                                    <>
                                        <div className="w-1/2 text-base leading-[1.25rem] font-normal text-green-600">
                                            {showAll
                                                ? (
                                                    i < currentIndex ||
                                                    (i === currentIndex && showAllPrevEnglish)
                                                )
                                                    ? english
                                                    : ""
                                                : i < currentIndex
                                                    ? english
                                                    : i === currentIndex
                                                        ? english
                                                        : ""}
                                        </div>

                                        <div className="w-1/2 text-base leading-[1.25rem] text-red-600">
                                            {showAll
                                                ? (
                                                    i < currentIndex ||
                                                    (i === currentIndex && showAllPrevEnglish)
                                                )
                                                    ? hindi
                                                    : ""
                                                : i < currentIndex
                                                    ? hindi
                                                    : i === currentIndex && !showEnglish
                                                        ? hindi
                                                        : ""}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="w-1/2 text-base leading-[1.25rem] text-red-600">
                                            {hindi}
                                        </div>

                                        <div className="w-1/2 text-base leading-[1.25rem] font-normal text-green-600">
                                            {showAll
                                                ? (
                                                    i < currentIndex ||
                                                    (i === currentIndex && showAllPrevEnglish)
                                                )
                                                    ? english
                                                    : ""
                                                : revealedAnswers.includes(i)
                                                    ? english
                                                    : ""}
                                        </div>
                                    </>
                                )}

                            </div>

                        );

                    })}

                </div>
            )
            }
        </div >

    );

});

VocabularyPlayer.displayName = "VocabularyPlayer";

export default VocabularyPlayer;