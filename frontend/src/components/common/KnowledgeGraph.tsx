import React, { useRef, useEffect } from "react";
import type { Document } from "../../types";

interface KnowledgeGraphProps {
  documents: Document[];
  citedDocIds?: number[];
}

interface Node {
  id: number;
  label: string;
  x: number;
  y: number;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  angle: number;
  type: "document" | "chunk";
  parentDocId?: number;
  status?: string;
}

export const KnowledgeGraph: React.FC<KnowledgeGraphProps> = ({
  documents,
  citedDocIds = []
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationRef = useRef<number | null>(null);
  const nodesRef = useRef<Node[]>([]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
    };
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    const nodes: Node[] = [];
    const center = { x: canvas.width / 2, y: canvas.height / 2 };

    documents.forEach((doc, idx) => {
      const dist = Math.min(36 + idx * 14, Math.min(canvas.width, canvas.height) * 0.36);
      const angle = (idx / Math.max(documents.length, 1)) * Math.PI * 2;
      const docNode: Node = {
        id: doc.id,
        label: doc.display_name,
        x: center.x + Math.cos(angle) * dist,
        y: center.y + Math.sin(angle) * dist,
        radius: doc.status === "Ready" ? 5 : 3.5,
        orbitRadius: dist,
        orbitSpeed: 0.0002,
        angle,
        type: "document",
        status: doc.status
      };
      nodes.push(docNode);

      if (doc.status === "Ready") {
        for (let c = 0; c < 3; c++) {
          const chunkAngle = (c / 3) * Math.PI * 2;
          nodes.push({
            id: -100 - doc.id * 10 - c,
            label: "",
            x: docNode.x + Math.cos(chunkAngle) * 14,
            y: docNode.y + Math.sin(chunkAngle) * 14,
            radius: 1.75,
            orbitRadius: 14,
            orbitSpeed: 0.002,
            angle: chunkAngle,
            type: "chunk",
            parentDocId: doc.id
          });
        }
      }
    });

    nodesRef.current = nodes;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const isDark = document.documentElement.classList.contains("dark");
      const accentColor = isDark ? "#6366f1" : "#4338ca";
      const mutedNode = isDark ? "rgba(163, 169, 184, 0.55)" : "rgba(87, 83, 78, 0.5)";
      const chunkColor = isDark ? "rgba(163, 169, 184, 0.25)" : "rgba(87, 83, 78, 0.22)";
      const edgeColor = isDark ? "rgba(238, 240, 245, 0.09)" : "rgba(28, 25, 23, 0.1)";
      const labelColor = isDark ? "rgba(163, 169, 184, 0.85)" : "rgba(87, 83, 78, 0.85)";
      const dangerColor = isDark ? "#ef4444" : "#b91c1c";

      const currentCenter = { x: canvas.width / 2, y: canvas.height / 2 };

      if (!prefersReducedMotion) {
        nodesRef.current.forEach((n) => {
          if (n.type === "document") {
            n.angle += n.orbitSpeed;
            n.x = currentCenter.x + Math.cos(n.angle) * n.orbitRadius;
            n.y = currentCenter.y + Math.sin(n.angle) * n.orbitRadius;
          } else if (n.type === "chunk") {
            const parent = nodesRef.current.find((p) => p.id === n.parentDocId);
            if (parent) {
              n.angle += n.orbitSpeed;
              n.x = parent.x + Math.cos(n.angle) * n.orbitRadius;
              n.y = parent.y + Math.sin(n.angle) * n.orbitRadius;
            }
          }
        });
      }

      // Draw edges
      nodesRef.current.forEach((n) => {
        if (n.type === "chunk") {
          const parent = nodesRef.current.find((p) => p.id === n.parentDocId);
          if (parent) {
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(parent.x, parent.y);
            ctx.strokeStyle = edgeColor;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }
      });

      // Draw cited trace lines
      if (citedDocIds.length > 0) {
        citedDocIds.forEach((citedId) => {
          const target = nodesRef.current.find((n) => n.id === citedId);
          if (target) {
            ctx.beginPath();
            ctx.moveTo(currentCenter.x, currentCenter.y);
            ctx.lineTo(target.x, target.y);
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        });

        ctx.beginPath();
        ctx.arc(currentCenter.x, currentCenter.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = accentColor;
        ctx.fill();
      }

      // Draw nodes
      nodesRef.current.forEach((n) => {
        const isCited = n.type === "document" && citedDocIds.includes(n.id);
        const isChildOfCited =
          n.type === "chunk" && n.parentDocId !== undefined && citedDocIds.includes(n.parentDocId);

        ctx.beginPath();
        ctx.arc(n.x, n.y, isCited ? n.radius + 1.5 : n.radius, 0, Math.PI * 2);
        if (n.type === "document") {
          ctx.fillStyle =
            n.status === "Failed"
              ? dangerColor
              : isCited
                ? accentColor
                : mutedNode;
        } else {
          ctx.fillStyle = isChildOfCited ? accentColor : chunkColor;
        }
        ctx.fill();

        if (n.type === "document") {
          ctx.fillStyle = isCited ? accentColor : labelColor;
          ctx.font = isCited ? '500 10px "JetBrains Mono", monospace' : '400 9px "JetBrains Mono", monospace';
          ctx.fillText(
            n.label.length > 16 ? `${n.label.slice(0, 15)}…` : n.label,
            n.x + 8,
            n.y + 3
          );
        }
      });

      if (!prefersReducedMotion) {
        animationRef.current = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [documents, citedDocIds]);

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
};
export default KnowledgeGraph;
