import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { Collection } from "../types";
import { useAuth } from "./AuthContext";

const DEFAULT_COLLECTIONS: Collection[] = [
  {
    id: "col-research",
    name: "Research & Reports",
    description: "Whitepapers, technical analyses, and quarterly reviews.",
    color: "blue",
    createdAt: new Date().toISOString()
  },
  {
    id: "col-contracts",
    name: "Legal & Compliance",
    description: "Agreements, SLAs, policy briefs, and audit files.",
    color: "emerald",
    createdAt: new Date().toISOString()
  },
  {
    id: "col-operations",
    name: "Operations & SOPs",
    description: "Runbooks, onboarding manuals, and project specifications.",
    color: "amber",
    createdAt: new Date().toISOString()
  }
];

interface CollectionsContextType {
  collections: Collection[];
  docCollections: Record<number, string>;
  getDocCollection: (docId: number) => Collection | undefined;
  assignDocToCollection: (docId: number, collectionId: string | null) => void;
  createCollection: (name: string, description: string, color?: Collection["color"]) => Collection;
  deleteCollection: (collectionId: string) => void;
}

const CollectionsContext = createContext<CollectionsContextType | undefined>(undefined);

export const CollectionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userKey = user?.id ?? "guest";
  const colStorageKey = `iris_collections_${userKey}`;
  const mapStorageKey = `iris_doc_collections_${userKey}`;

  const [collections, setCollections] = useState<Collection[]>(DEFAULT_COLLECTIONS);
  const [docCollections, setDocCollections] = useState<Record<number, string>>({});

  useEffect(() => {
    try {
      const savedCols = localStorage.getItem(colStorageKey);
      if (savedCols) {
        const parsed = JSON.parse(savedCols);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCollections(parsed);
        }
      } else {
        setCollections(DEFAULT_COLLECTIONS);
      }

      const savedMap = localStorage.getItem(mapStorageKey);
      setDocCollections(savedMap ? JSON.parse(savedMap) : {});
    } catch {
      setCollections(DEFAULT_COLLECTIONS);
      setDocCollections({});
    }
  }, [colStorageKey, mapStorageKey]);

  const persistCollections = useCallback(
    (next: Collection[]) => {
      setCollections(next);
      localStorage.setItem(colStorageKey, JSON.stringify(next));
    },
    [colStorageKey]
  );

  const persistMap = useCallback(
    (next: Record<number, string>) => {
      setDocCollections(next);
      localStorage.setItem(mapStorageKey, JSON.stringify(next));
    },
    [mapStorageKey]
  );

  const assignDocToCollection = useCallback(
    (docId: number, collectionId: string | null) => {
      const next = { ...docCollections };
      if (!collectionId) {
        delete next[docId];
      } else {
        next[docId] = collectionId;
      }
      persistMap(next);
    },
    [docCollections, persistMap]
  );

  const getDocCollection = useCallback(
    (docId: number) => {
      const colId = docCollections[docId];
      if (!colId) return undefined;
      return collections.find((c) => c.id === colId);
    },
    [collections, docCollections]
  );

  const createCollection = useCallback(
    (name: string, description: string, color: Collection["color"] = "blue") => {
      const newCol: Collection = {
        id: `col-${Date.now()}`,
        name: name.trim(),
        description: description.trim() || "Custom document collection",
        color,
        createdAt: new Date().toISOString()
      };
      persistCollections([...collections, newCol]);
      return newCol;
    },
    [collections, persistCollections]
  );

  const deleteCollection = useCallback(
    (collectionId: string) => {
      persistCollections(collections.filter((c) => c.id !== collectionId));
      const nextMap = { ...docCollections };
      for (const [docIdStr, colId] of Object.entries(nextMap)) {
        if (colId === collectionId) {
          delete nextMap[Number(docIdStr)];
        }
      }
      persistMap(nextMap);
    },
    [collections, docCollections, persistCollections, persistMap]
  );

  return (
    <CollectionsContext.Provider
      value={{
        collections,
        docCollections,
        getDocCollection,
        assignDocToCollection,
        createCollection,
        deleteCollection
      }}
    >
      {children}
    </CollectionsContext.Provider>
  );
};

export const useCollections = () => {
  const ctx = useContext(CollectionsContext);
  if (!ctx) throw new Error("useCollections must be used within CollectionsProvider");
  return ctx;
};
