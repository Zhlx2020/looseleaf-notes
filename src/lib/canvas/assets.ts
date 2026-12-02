/**
 * 画板素材库 —— 纯浏览器端(localStorage)的选中元素片段。
 *
 * 只存选中元素 + 它们引用的 files;保存 / 插入时都重新分配 id,
 * 这样同一素材可以反复插入、也不会和画布上已有元素或图片撞 id。
 * 不触碰画板保存链路,不发网络请求。
 */

import type { CanvasElement, FileData, Scene } from "@usememos/canvas";

const STORAGE_KEY = "ll-canvas-assets";
const MAX_ASSETS = 60;

export interface CanvasAsset {
  id: string;
  name: string;
  createdAt: number;
  elements: CanvasElement[];
  files: Record<string, FileData>;
}

export interface SavedAsset extends CanvasAsset {
  /** 保存时生效的 id 映射,便于验收/调试。 */
  idMap: Record<string, string>;
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 只保留引擎认识的场景结构,拒绝损坏/伪造的 localStorage 数据。 */
function normalizeAsset(raw: unknown): CanvasAsset | null {
  if (!isRecord(raw)) return null;
  const elements = Array.isArray(raw.elements) ? (raw.elements.filter(isRecord) as CanvasElement[]) : [];
  if (elements.length === 0) return null;
  const files: Record<string, FileData> = {};
  if (isRecord(raw.files)) {
    for (const [key, value] of Object.entries(raw.files)) {
      if (isRecord(value) && typeof value.mimeType === "string" && typeof value.dataURL === "string") {
        files[key] = value as unknown as FileData;
      }
    }
  }
  return {
    id: typeof raw.id === "string" ? raw.id : newId(),
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.slice(0, 80) : "未命名素材",
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    elements,
    files,
  };
}

function readRaw(): CanvasAsset[] {
  if (typeof window === "undefined") return [];
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.assets) ? parsed.assets : [];
    return list.map(normalizeAsset).filter((a): a is CanvasAsset => a !== null);
  } catch {
    return [];
  }
}

function writeRaw(assets: CanvasAsset[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ assets }));
    return true;
  } catch {
    // 图片素材较大,超出配额时返回 false,由 UI 提示用户
    return false;
  }
}

export function listAssets(): CanvasAsset[] {
  return readRaw().sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 从当前场景抽出选中元素及其 files,深拷贝并重命名所有 id。
 * 组内的其他成员、绑定箭头、文本容器等关联元素会一并带上,保证片段可独立复用。
 */
export function saveSelectionAsset(scene: Scene, selection: string[], name: string): SavedAsset | null {
  const ids = new Set(selection);
  if (ids.size === 0) return null;

  // 闭包扩展:组内成员、箭头绑定两端、文本容器与其绑定文本都要跟着走
  let changed = true;
  while (changed) {
    changed = false;
    for (const el of scene.elements) {
      if (!ids.has(el.id)) continue;
      const related = [
        ...(el.groupIds ?? []),
        ...((el as { boundElements?: { id?: string }[] }).boundElements ?? []).map((b) => b.id),
        ...((el as { containerId?: string | null }).containerId ? [(el as { containerId: string }).containerId] : []),
        ...((el as { startBinding?: { elementId?: string } | null }).startBinding?.elementId
          ? [(el as { startBinding: { elementId: string } }).startBinding.elementId]
          : []),
        ...((el as { endBinding?: { elementId?: string } | null }).endBinding?.elementId
          ? [(el as { endBinding: { elementId: string } }).endBinding.elementId]
          : []),
      ];
      for (const id of related) {
        if (typeof id === "string" && scene.elements.some((candidate) => candidate.id === id) && !ids.has(id)) {
          ids.add(id);
          changed = true;
        }
      }
    }
  }

  const selected = scene.elements.filter((el) => ids.has(el.id));
  if (selected.length === 0) return null;

  const used = new Set(scene.elements.map((el) => el.id));
  const idMap: Record<string, string> = {};
  for (const el of selected) {
    let id = newId();
    while (used.has(id)) id = newId();
    used.add(id);
    idMap[el.id] = id;
  }

  const elements: CanvasElement[] = selected.map((el) => {
    const copy = structuredClone(el) as CanvasElement & Record<string, unknown>;
    copy.id = idMap[el.id];
    copy.groupIds = (el.groupIds ?? []).map((gid) => {
      if (!idMap[gid]) idMap[gid] = newId();
      return idMap[gid];
    });
    if (copy.boundElements) {
      copy.boundElements = (el.boundElements ?? []).map((bound) => ({ ...bound, id: idMap[bound.id] ?? bound.id }));
    }
    if (typeof copy.containerId === "string" && copy.containerId) {
      copy.containerId = idMap[copy.containerId] ?? copy.containerId;
    }
    if (isRecord(copy.startBinding) && typeof copy.startBinding.elementId === "string") {
      copy.startBinding = { ...copy.startBinding, elementId: idMap[copy.startBinding.elementId] ?? copy.startBinding.elementId };
    }
    if (isRecord(copy.endBinding) && typeof copy.endBinding.elementId === "string") {
      copy.endBinding = { ...copy.endBinding, elementId: idMap[copy.endBinding.elementId] ?? copy.endBinding.elementId };
    }
    return copy;
  });

  // 图片元素引用 fileId → 只抽这些图片,并给 file id 换新名字
  const imageIds = new Set(
    elements.flatMap((el) => (el.type === "image" && typeof el.fileId === "string" ? [el.fileId] : [])),
  );
  const files: Record<string, FileData> = {};
  for (const fileId of imageIds) {
    const file = scene.files[fileId];
    if (!file) continue;
    let nextId = newId();
    while (nextId in files || nextId in scene.files) nextId = newId();
    idMap[fileId] = nextId;
    files[nextId] = structuredClone(file);
  }
  for (const el of elements) {
    if (el.type === "image" && typeof el.fileId === "string" && idMap[el.fileId]) {
      el.fileId = idMap[el.fileId];
    }
  }

  const asset: CanvasAsset = {
    id: newId(),
    name: name.trim().slice(0, 80) || "未命名素材",
    createdAt: Date.now(),
    elements,
    files,
  };
  const assets = [asset, ...readRaw()].slice(0, MAX_ASSETS);
  if (!writeRaw(assets)) return null;
  return { ...asset, idMap };
}

/**
 * 插入素材:再次深拷贝并换 id(同一素材可以重复插入),
 * 坐标按目标视口居中平移;这些坐标是引擎接受的字段,几何仍由引擎渲染/保存。
 */
export function insertAsset(
  scene: Scene,
  asset: CanvasAsset,
  view: { width: number; height: number; scrollX: number; scrollY: number; zoom: number },
): { scene: Scene; ids: string[] } | null {
  const sources = asset.elements.filter((el) => !el.isDeleted);
  const elements = sources.map((el) => structuredClone(el) as CanvasElement & Record<string, unknown>);
  if (elements.length === 0) return null;

  const used = new Set(scene.elements.map((el) => el.id));
  const idMap: Record<string, string> = {};
  for (const el of elements) {
    let id = newId();
    while (used.has(id)) id = newId();
    used.add(id);
    idMap[el.id] = id;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }
  const zoom = view.zoom > 0 ? view.zoom : 1;
  // 引擎的 Screen = (Scene + scroll) × zoom,视口中心对应 screenToScene(width/2, height/2)。
  const [centerX, centerY] = [view.width / 2 / zoom - view.scrollX, view.height / 2 / zoom - view.scrollY];
  const targetX = centerX - (maxX - minX) / 2;
  const targetY = centerY - (maxY - minY) / 2;
  const dx = targetX - minX;
  const dy = targetY - minY;
  for (const el of elements) {
    // 用循环索引对齐 sources(此时 el.id 可能已被改写)
    const source = sources[elements.indexOf(el)];
    el.id = idMap[el.id];
    el.x += dx;
    el.y += dy;
    el.isDeleted = false;
    el.groupIds = (source?.groupIds ?? []).map((gid) => idMap[gid] ?? gid);
    if (el.boundElements) {
      el.boundElements = el.boundElements.map((bound) => ({ ...bound, id: idMap[bound.id] ?? bound.id }));
    }
    if (typeof el.containerId === "string") el.containerId = idMap[el.containerId] ?? el.containerId;
    if (isRecord(el.startBinding) && typeof el.startBinding.elementId === "string") {
      el.startBinding = { ...el.startBinding, elementId: idMap[el.startBinding.elementId] ?? el.startBinding.elementId };
    }
    if (isRecord(el.endBinding) && typeof el.endBinding.elementId === "string") {
      el.endBinding = { ...el.endBinding, elementId: idMap[el.endBinding.elementId] ?? el.endBinding.elementId };
    }
  }

  const files: Record<string, FileData> = {};
  for (const [fileId, file] of Object.entries(asset.files)) {
    let nextId = newId();
    while (nextId in files || nextId in scene.files) nextId = newId();
    idMap[fileId] = nextId;
    files[nextId] = structuredClone(file);
  }
  for (const el of elements) {
    if (el.type === "image" && typeof el.fileId === "string" && idMap[el.fileId]) el.fileId = idMap[el.fileId];
  }

  return {
    scene: {
      ...scene,
      elements: [...scene.elements, ...elements],
      files: { ...scene.files, ...files },
    },
    ids: elements.map((el) => el.id),
  };
}

export function deleteAsset(id: string): boolean {
  const assets = readRaw();
  const next = assets.filter((asset) => asset.id !== id);
  return next.length !== assets.length && writeRaw(next);
}
