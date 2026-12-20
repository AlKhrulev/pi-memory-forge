import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { type ExtensionAPI, type ExtensionContext, getAgentDir } from "@earendil-works/pi-coding-agent";
import { INDEX_FILE, type IndexSnapshot, indexWarnings, listMemories, loadSettings, memoryDir, projectRoot, readIndex, resolvePath, type Settings, sizeWarning, withSetting } from "./core.ts";
import { memorySection } from "./prompts.ts";

const SECTION = "memory"; // pi renders it as <memory>…</memory>

export default function memoryForge(pi: ExtensionAPI) {
  let active: Settings | undefined;
  let root: string | undefined;
  let dir: string | undefined;
  let index: IndexSnapshot | undefined;
  let failed = false; // directory not creatable: inject nothing until the directory changes or the session reloads
  const warned = new Set<string>();

  const notify = (ctx: ExtensionContext, msg: string, level: "info" | "warning" = "info") =>
    ctx.hasUI ? ctx.ui.notify(msg, level) : console.error(msg);
  // settings are reread every turn: warn once per session, not once per turn
  const warn = (ctx: ExtensionContext, msg: string) => {
    if (!warned.has(msg)) (warned.add(msg), notify(ctx, msg, "warning"));
  };

  const projectFile = (ctx: ExtensionContext) => join(ctx.cwd, ".pi", "pi-memory-forge.json");

  function settings(ctx: ExtensionContext): Settings {
    const agentDir = getAgentDir();
    const { settings, warnings } = loadSettings(join(agentDir, "pi-memory-forge.json"), ctx.isProjectTrusted() ? projectFile(ctx) : undefined, process.env, agentDir);
    warnings.forEach((w) => warn(ctx, w));
    return settings;
  }

  const directory = (ctx: ExtensionContext, s: Settings) =>
    memoryDir(getAgentDir(), (root ??= projectRoot(ctx.cwd)), s.memoryDir);

  function loadIndex(ctx: ExtensionContext, d: string, previous?: IndexSnapshot) {
    try {
      return readIndex(d, previous);
    } catch (e) {
      warn(ctx, `pi-memory-forge: cannot read ${join(d, INDEX_FILE)}: ${(e as Error).message}`);
      return undefined;
    }
  }

  function refresh(ctx: ExtensionContext) {
    active = settings(ctx);
    if (!active.enabled) {
      index = undefined;
      return;
    }
    const d = directory(ctx, active);
    if (dir !== d) {
      dir = d;
      index = undefined;
      failed = false;
      try {
        mkdirSync(d, { recursive: true });
      } catch (e) {
        failed = true;
        warn(ctx, `pi-memory-forge: cannot create ${d}: ${(e as Error).message}. Memory is off for this session.`);
      }
    }
    if (!failed) index = loadIndex(ctx, d, index);
  }

  function start(ctx: ExtensionContext) {
    root = dir = undefined;
    index = undefined;
    failed = false;
    warned.clear();
    refresh(ctx);
  }

  pi.on("session_start", (_e, ctx) => start(ctx));
  pi.on("session_tree", (_e, ctx) => start(ctx));
  // compaction drops the tool history that showed this session's memory writes: reread the index
  pi.on("session_compact", (_e, ctx) => start(ctx));

  pi.on("before_agent_start", (event, ctx) => {
    const sections = event.systemPromptOptions.sections;
    refresh(ctx);
    if (dir && index) sections[SECTION] = memorySection(dir, index.prompt);
    else delete sections[SECTION];
  });

  pi.on("tool_result", (event, ctx) => {
    if (!active?.enabled || !dir || failed || event.isError) return;
    const { path, command } = event.input as { path?: unknown; command?: unknown };
    const resolved = typeof path === "string" ? resolvePath(path, ctx.cwd) : undefined;
    const file = resolved && dirname(resolved) === dir ? basename(resolved) : undefined;
    const write = event.toolName === "write" || event.toolName === "edit";
    if (active.notify && ctx.hasUI && file?.endsWith(".md")) {
      if (file === INDEX_FILE) {
        if (write) ctx.ui.notify("Updated memory index", "info");
      } else if (event.toolName === "read") {
        ctx.ui.notify(`Read from memory: ${file}`, "info");
      } else if (write) {
        ctx.ui.notify(`${event.toolName === "edit" ? "Edited" : "Wrote"} memory: ${file}`, "info");
      }
    }

    // Shell commands naming the index get the size check, but not notifications.
    const bashMayTouchIndex = event.toolName === "bash" && typeof command === "string" && command.includes(INDEX_FILE);
    if (!(write && file === INDEX_FILE) && !bashMayTouchIndex) return;
    const snapshot = loadIndex(ctx, dir, index);
    const warning = snapshot && sizeWarning(snapshot.text);
    if (warning) return { content: [...event.content, { type: "text", text: warning }] };
  });

  function toggle(ctx: ExtensionContext, key: "enabled" | "notify", value: boolean) {
    if (key === "enabled" && process.env.PI_MEMORY_FORGE_DISABLE === "1") return notify(ctx, "PI_MEMORY_FORGE_DISABLE=1 keeps memory off whatever the settings say: unset it first.", "warning");
    if (!ctx.isProjectTrusted()) return notify(ctx, `This project is not trusted: its .pi/pi-memory-forge.json is ignored. Trust it first, or set ${key} in the global file.`, "warning");
    const file = projectFile(ctx);
    try {
      const text = withSetting(existsSync(file) ? readFileSync(file, "utf8") : undefined, key, value);
      mkdirSync(join(ctx.cwd, ".pi"), { recursive: true });
      writeFileSync(file, text);
    } catch (e) {
      return notify(ctx, `pi-memory-forge: cannot update ${file}: ${(e as Error).message}`, "warning");
    }
    const label = key === "notify" ? "Memory notifications" : "Memory";
    notify(ctx, `${label} ${value ? "enabled" : "disabled"} for this project from the next run.`);
  }

  pi.registerCommand("memory", {
    description: "Show this project's memories, check the index, or change memory settings",
    handler: async (_args, ctx) => {
      const s = settings(ctx);
      const d = directory(ctx, s);
      const snapshot = loadIndex(ctx, d);
      let records: string[];
      let checks: string[] = [];
      try {
        const mems = listMemories(d);
        records = mems.map((m) => `- ${m.name} [${m.type}] — ${m.description}`);
        if (snapshot) checks = indexWarnings(snapshot.text, mems.map((m) => m.file));
        else checks = ["Index unreadable; skipped consistency checks."];
      } catch (e) {
        records = [`Cannot list memories: ${(e as Error).message}`];
      }
      const summary = [
        `Memory ${s.enabled ? "on" : "off"}; notifications ${s.notify ? "on" : "off"} — ${d}`,
        ...(records.length ? records : ["(no memory yet)"]),
        ...(checks.length ? ["Index checks:", ...checks.map((check) => `- ${check}`)] : []),
      ].join("\n");
      if (!ctx.hasUI) return console.log(summary);
      const actions = [
        "Open folder", "Show MEMORY.md", `${s.enabled ? "Disable" : "Enable"} for this project`,
        `Turn memory notifications ${s.notify ? "off" : "on"}`,
      ];
      const pick = await ctx.ui.select(summary, actions);
      if (pick === actions[0]) {
        const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
        if (!existsSync(d)) return notify(ctx, `${d} does not exist yet.`, "warning");
        await pi.exec(opener, [d]).catch(() => notify(ctx, d));
      } else if (pick === actions[1]) {
        const latest = loadIndex(ctx, d);
        if (latest) notify(ctx, latest.text || "(empty)");
      } else if (pick === actions[2]) toggle(ctx, "enabled", !s.enabled);
      else if (pick === actions[3]) toggle(ctx, "notify", !s.notify);
    },
  });
}
