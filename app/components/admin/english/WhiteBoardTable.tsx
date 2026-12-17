
"use client";

import { useState, useRef } from "react";

interface WhiteBoardTableProps {
  id: string;
  x: number;
  y: number;
  rows: number;
  cols: number;
  selected: boolean;
  onMouseDown: (id: string, e: React.MouseEvent) => void;
  onDelete: (id: string) => void;
}

export default function WhiteBoardTable({
  id,
  x,
  y,
  rows,
  cols,
  selected,
  onMouseDown,
  onDelete,
}: WhiteBoardTableProps) {
  const [cells, setCells] = useState<string[][]>(() =>
    Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => "")
    )
  );

  const inputRefs = useRef<(HTMLInputElement | null)[][]>([]);

  const updateCell = (
    rowIndex: number,
    colIndex: number,
    value: string
  ) => {
    setCells((prev) => {
      const copy = prev.map((row) => [...row]);
      copy[rowIndex][colIndex] = value;
      return copy;
    });
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number
  ) => {
    if (e.key !== "Tab" || e.shiftKey) return;

    const isLastRow = rowIndex === cells.length - 1;
    const isLastColumn = colIndex === cells[rowIndex].length - 1;

    if (isLastRow && isLastColumn) {
      e.preventDefault();

      const columnCount = cells[0]?.length || cols;

      setCells((prev) => [
        ...prev,
        Array.from({ length: columnCount }, () => ""),
      ]);

      requestAnimationFrame(() => {
        inputRefs.current[rowIndex + 1]?.[0]?.focus();
      });
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        left: x,
        top: y,
        userSelect: "none",
      }}
    >
      <div className="relative bg-white">



        {/* ROW / COLUMN CONTROLS */}
        <div className="flex items-center gap-1 mb-1 flex-wrap">
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() =>
              setCells((prev) => [
                ...prev,
                Array.from({ length: prev[0]?.length || cols }, () => ""),
              ])
            }
            className="px-2 py-1 text-xs bg-blue-100 rounded"
          >
            + Row
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() =>
              setCells((prev) => prev.length > 1 ? prev.slice(0, -1) : prev)
            }
            className="px-2 py-1 text-xs bg-gray-100 rounded"
          >
            − Row
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() =>
              setCells((prev) => prev.map((row) => [...row, ""]))
            }
            className="px-2 py-1 text-xs bg-blue-100 rounded"
          >
            + Column
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() =>
              setCells((prev) =>
                prev.map((row) => row.length > 1 ? row.slice(0, -1) : row)
              )
            }
            className="px-2 py-1 text-xs bg-gray-100 rounded"
          >
            − Column
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => onDelete(id)}
            className="w-7 h-7 flex items-center justify-center bg-red-500 hover:bg-red-700 text-white rounded font-bold ml-1"
            title="Delete Table"
          >
            ×
          </button>
        </div>

        {/* TABLE */}
        <table
          onMouseDown={(e) => onMouseDown(id, e)}
          className={`border-collapse bg-white ${selected ? "ring-2 ring-blue-500" : ""
            }`}
          style={{
            tableLayout: "auto",
            width: "max-content",
            cursor: "move",
          }}
        >
          <tbody>
            {cells.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, colIndex) => (
                  <td
                    key={colIndex}
                    className="border border-gray-500 p-0"
                    style={{ cursor: "move" }}
                  >
                    <input
                      ref={(el) => {
                        if (!inputRefs.current[rowIndex]) {
                          inputRefs.current[rowIndex] = [];
                        }
                        inputRefs.current[rowIndex][colIndex] = el;
                      }}
                      value={cell}
                      onMouseDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) =>
                        handleCellKeyDown(e, rowIndex, colIndex)
                      }
                      onChange={(e) =>
                        updateCell(
                          rowIndex,
                          colIndex,
                          e.target.value
                        )
                      }
                      className="block min-w-28 w-full h-10 box-border m-0 px-2 text-sm leading-[40px] outline-none bg-transparent"
                      style={{
                        width: `${Math.max(
                          112,
                          (cell.length + 2) * 8
                        )}px`,
                        cursor: "text",
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
