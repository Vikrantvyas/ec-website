"use client";

import { useState, useRef, useEffect } from "react";
import WhiteBoardTable from "./WhiteBoardTable";

export default function WhiteBoard() {

  const LINE_HEIGHT = 32;

  const [items, setItems] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [draggingTableId, setDraggingTableId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [color, setColor] = useState("black");
  const [underline, setUnderline] = useState(false);
  const [fontSize, setFontSize] = useState(18);

  const [draggingId, setDraggingId] = useState<string | null>(null);

  const historyRef = useRef<any[]>([]);
  const redoRef = useRef<any[]>([]);
  const clipboardRef = useRef<any>(null);
  const textareaRefs = useRef<{ [key: string]: HTMLTextAreaElement | null }>({});

  // ---------------- HISTORY ----------------
  const saveHistory = (newItems: any[]) => {
    historyRef.current.push(items);
    setItems(newItems);
    redoRef.current = [];
  };

  // ---------------- EDIT ----------------
  const startEditing = (id: string) => {
    setEditingId(id);
    setSelectedId(id);
  };

  const updateText = (id: string, value: string) => {
    setItems(prev =>
      prev.map(i => i.id === id ? { ...i, text: value } : i)
    );
  };
  // ---------------- ADD TABLE ----------------
  const addTable = () => {
    const id = `table-${Date.now()}`;

    setTables(prev => [
      ...prev,
      {
        id,
        x: 100,
        y: 100,
        rows: 3,
        cols: 3
      }
    ]);

    setSelectedId(null);
    setEditingId(null);
    setSelectedTableId(id);
  };
  // ---------------- ADD ----------------
  const addText = (e: any) => {

    // अगर drag हो रहा है तो नया text मत बनाओ
    if (draggingId) return;

    const rect = e.currentTarget.getBoundingClientRect();

    let x = e.clientX - rect.left;
    let y = e.clientY - rect.top;

    y = Math.round(y / LINE_HEIGHT) * LINE_HEIGHT;

    const id = Date.now().toString();

    const newItems = [
      ...items,
      { id, text: "", x, y, color, underline, fontSize }
    ];

    saveHistory(newItems);
    startEditing(id);
  };

  // ---------------- DELETE ----------------
  const deleteItem = () => {
    if (!selectedId) return;
    saveHistory(items.filter(i => i.id !== selectedId));
    setSelectedId(null);
    setEditingId(null);
  };

  const clearAll = () => {
    saveHistory([]);
    setSelectedId(null);
    setEditingId(null);
  };

  // ---------------- CLIPBOARD ----------------
  const copy = () => {
    if (!selectedId) return;
    clipboardRef.current = items.find(i => i.id === selectedId);
  };

  const cut = () => {
    copy();
    deleteItem();
  };

  const paste = () => {
    if (!clipboardRef.current) return;

    const item = clipboardRef.current;

    const newItem = {
      ...item,
      id: Date.now().toString(),
      x: item.x + 20,
      y: item.y + LINE_HEIGHT
    };

    const newItems = [...items, newItem];
    saveHistory(newItems);
    startEditing(newItem.id);
  };

  // ---------------- DRAG ----------------
  const handleMouseDown = (id: string, e: any) => {
    e.stopPropagation();
    setDraggingId(id);
    setSelectedId(id);
  };

  const handleTableMouseDown = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDraggingTableId(id);
    setSelectedTableId(id);
    setSelectedId(null);
    setEditingId(null);
  };

  const handleMouseMove = (e: any) => {
    if (!draggingId && !draggingTableId) return;

    const rect = e.currentTarget.getBoundingClientRect();

    let x = e.clientX - rect.left;
    let y = e.clientY - rect.top;

    y = Math.floor(y / LINE_HEIGHT) * LINE_HEIGHT;

    if (draggingId) {
      setItems(prev =>
        prev.map(i =>
          i.id === draggingId ? { ...i, x, y } : i
        )
      );
    }

    if (draggingTableId) {
      setTables(prev =>
        prev.map(table =>
          table.id === draggingTableId ? { ...table, x, y } : table
        )
      );
    }
  };

  const handleMouseUp = () => {
    setDraggingId(null);
    setDraggingTableId(null);
  };

  // ---------------- UNDO / REDO ----------------
  const undo = () => {
    if (historyRef.current.length === 0) return;
    const prev = historyRef.current.pop();
    redoRef.current.push(items);
    setItems(prev || []);
    setEditingId(null);
    setSelectedId(null);
  };

  const redo = () => {
    if (redoRef.current.length === 0) return;
    const next = redoRef.current.pop();
    historyRef.current.push(items);
    setItems(next || []);
    setEditingId(null);
    setSelectedId(null);
  };

  // ---------------- STYLE APPLY ----------------


  // ---------------- SHORTCUTS ----------------
  useEffect(() => {
    const handleKey = (e: any) => {

      if (e.ctrlKey && e.key === "z") undo();
      if (e.ctrlKey && e.key === "y") redo();
      if (e.ctrlKey && e.key === "c") copy();
      if (e.ctrlKey && e.key === "x") cut();
      if (e.ctrlKey && e.key === "v") paste();

      if (e.key === "Delete") deleteItem();

      // ESC → exit editing
      if (e.key === "Escape") {
        setEditingId(null);
      }

    };

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);

  }, [items, selectedId]);

  // ---------------- UI ----------------
  return (

    <div className="w-full h-full min-w-0 flex flex-col">

      {/* TOOLBAR */}
      <div className="flex gap-2 p-2 border-b items-center flex-wrap">

        <button
          onClick={clearAll}
          className="px-2 py-1 bg-red-500 text-white text-xs rounded"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={addTable}
          className="px-2 py-1 bg-blue-600 text-white text-xs rounded"
        >
          + Table
        </button>
        <div className="flex gap-2 items-center">

          {["black", "red", "blue", "green", "purple", "orange"].map(c => (
            <div
              key={c}
              onMouseDown={(e) => {
                e.preventDefault();

                setColor(c);

                if (editingId) {

                  const current = items.find(i => i.id === editingId);
                  if (!current) return;

                  // 🔥 TEXT WIDTH CALCULATION (PERFECT)
                  const canvas = document.createElement("canvas");
                  const ctx = canvas.getContext("2d");

                  if (!ctx) return;

                  ctx.font = `${fontSize}px Arial`;

                  const textWidth = ctx.measureText(current.text || "").width;

                  const id = Date.now().toString();

                  const newItem = {
                    id,
                    text: "",
                    x: current.x + textWidth + 15,
                    y: current.y,
                    color: c,
                    underline,
                    fontSize
                  };

                  setItems(prev => [...prev, newItem]);

                  setEditingId(id);
                  setSelectedId(id);
                }
              }}
              className={`w-7 h-7 rounded-full cursor-pointer border-2 border-gray-500 ${color === c ? "ring-2 ring-black scale-110" : ""
                }`}
              style={{ backgroundColor: c }}
            />
          ))}

        </div>

        <button
          onClick={() => setUnderline(prev => !prev)}
          className={`px-2 py-1 text-xs border rounded ${underline ? "bg-gray-300" : ""}`}
        >
          U
        </button>

        <select
          value={fontSize}
          onChange={(e) => setFontSize(Number(e.target.value))}
          className="text-xs border px-1"
        >
          <option value={18}>Small</option>
          <option value={24}>Normal</option>
          <option value={32}>Big</option>
          <option value={40}>XL</option>
        </select>

      </div>

      {/* BOARD */}
      <div
        className="flex-1 relative bg-white"
        onClick={addText}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        style={{
          backgroundColor: "#ffffff",
          backgroundImage:
            "repeating-linear-gradient(to bottom, #e5e7eb 0px, #e5e7eb 1px, transparent 1px, transparent 32px)",
          backgroundSize: `100% ${LINE_HEIGHT}px`,
          backgroundRepeat: "repeat",
          backgroundPosition: "top left",
        }}
      >

        {items.map(item => (

          <div
            key={item.id}

            onDoubleClick={(e) => {
              e.stopPropagation();
              startEditing(item.id);
            }}
            style={{
              position: "absolute",
              top: item.y,
              left: item.x,
              width: `calc(100% - ${item.x}px - 20px)`,
              color: item.color,
              fontSize: item.fontSize,
              cursor: "default",
              fontFamily: /[\u0900-\u097F]/.test(item.text)
                ? "'Noto Sans Devanagari', sans-serif"
                : "Arial"
            }}
          >

            {editingId === item.id ? (

              <textarea
                ref={(el) => {
                  if (el) textareaRefs.current[item.id] = el;
                }}
                autoFocus
                value={item.text}
                onChange={(e) => {
                  e.currentTarget.style.height = "auto";
                  e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                  updateText(item.id, e.target.value);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onBlur={() => setEditingId(null)}
                className="outline-none bg-transparent resize-none"
                style={{
                  display: "block",
                  width: "100%",
                  minHeight: "32px",
                  height: "32px",
                  margin: 0,
                  padding: 0,
                  lineHeight: `${LINE_HEIGHT}px`,
                  textDecoration: item.underline ? "underline" : "none",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "break-word",
                  wordBreak: "normal",
                  boxSizing: "border-box",
                  cursor: "text",
                  overflow: "hidden"
                }}
              />

            ) : (

              <span
                onMouseDown={(e) => handleMouseDown(item.id, e)}
                style={{
                  display: "block",
                  textDecoration: item.underline ? "underline" : "none",
                  cursor: "grab",
                  userSelect: "none",
                  WebkitUserSelect: "none",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "break-word",
                  wordBreak: "normal",
                  lineHeight: `${LINE_HEIGHT}px`,
                }}
              >
                {item.text}
              </span>

            )}

          </div>

        ))}
        {tables.map(table => (
          <WhiteBoardTable
            key={table.id}
            id={table.id}
            x={table.x}
            y={table.y}
            rows={table.rows}
            cols={table.cols}
            selected={selectedTableId === table.id}
            onMouseDown={handleTableMouseDown}
            onDelete={(id) =>
              setTables(prev => prev.filter(table => table.id !== id))
            }
          />
        ))}
      </div>

    </div >
  );
}