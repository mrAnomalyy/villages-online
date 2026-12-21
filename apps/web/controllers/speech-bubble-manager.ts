import type * as BabylonCore from "@babylonjs/core";
import type { DynamicTexture, Mesh, Scene, StandardMaterial } from "@babylonjs/core";
import type { EntitySnapshot, ServerChatMessage } from "@villages/shared";

type SpeechBubbleRecord = {
  mesh: Mesh;
  material: StandardMaterial;
  texture: DynamicTexture;
  createdAt: number;
  speakerId: string;
  isSelf: boolean;
};

const BUBBLE_TTL_MS = 5500;
const BUBBLE_FADE_START_MS = 4000;
const BUBBLE_FADE_DURATION_MS = 1500;
const PLAYER_BUBBLE_OFFSET_Y = 4.4;
const ENTITY_BUBBLE_OFFSET_Y = 4.3;

/**
 * Manages overhead 3D speech bubbles for nearby `say` and `yell` chat messages,
 * handling canvas rendering, position tracking, fade-out, and TTL cleanup.
 */
export class SpeechBubbleManager {
  private readonly core: typeof BabylonCore;
  private readonly scene: Scene;
  private readonly bubbles = new Map<string, SpeechBubbleRecord>();

  constructor(core: typeof BabylonCore, scene: Scene) {
    this.core = core;
    this.scene = scene;
  }

  public showMessage(
    message: ServerChatMessage,
    player: EntitySnapshot,
    entities: EntitySnapshot[]
  ): void {
    if (message.channel !== "say" && message.channel !== "yell") {
      return;
    }

    const { speakerId, isSelf } = this.resolveSpeaker(message, player, entities);
    const existing = this.bubbles.get(speakerId);
    if (existing) {
      this.disposeRecord(existing);
      this.bubbles.delete(speakerId);
    }

    const record = this.createBubbleRecord(message, speakerId, isSelf);
    this.positionBubble(record, player, entities, message.position);
    this.bubbles.set(speakerId, record);
  }

  public update(player: EntitySnapshot, entities: EntitySnapshot[]): void {
    const now = performance.now();

    for (const [speakerId, bubble] of this.bubbles.entries()) {
      const ageMs = now - bubble.createdAt;
      if (ageMs > BUBBLE_TTL_MS) {
        this.disposeRecord(bubble);
        this.bubbles.delete(speakerId);
        continue;
      }

      bubble.material.alpha = this.computeAlpha(ageMs);
      this.positionBubble(bubble, player, entities);
    }
  }

  public dispose(): void {
    for (const bubble of this.bubbles.values()) {
      this.disposeRecord(bubble);
    }
    this.bubbles.clear();
  }

  private resolveSpeaker(
    message: ServerChatMessage,
    player: EntitySnapshot,
    entities: EntitySnapshot[]
  ): { speakerId: string; isSelf: boolean } {
    const isSelf = message.senderId === player.id || message.senderNickname === player.label;
    if (isSelf) {
      return { speakerId: message.senderId, isSelf: true };
    }

    const entity = entities.find(
      (candidate) => candidate.id === message.senderId || candidate.label === message.senderNickname
    );
    return { speakerId: entity ? entity.id : message.senderId, isSelf: false };
  }

  private createBubbleRecord(
    message: ServerChatMessage,
    speakerId: string,
    isSelf: boolean
  ): SpeechBubbleRecord {
    const timestamp = Date.now();
    const plane = this.core.MeshBuilder.CreatePlane(
      `bubble-${speakerId}-${timestamp}`,
      { width: 3.4, height: 1.05 },
      this.scene
    );
    plane.billboardMode = this.core.Mesh.BILLBOARDMODE_ALL;
    plane.isPickable = false;

    const texture = new this.core.DynamicTexture(
      `bubble-tex-${speakerId}-${timestamp}`,
      { width: 512, height: 160 },
      this.scene
    );
    texture.hasAlpha = true;
    this.paintBubble(texture.getContext() as unknown as CanvasRenderingContext2D, message);
    texture.update();

    const material = new this.core.StandardMaterial(`bubble-mat-${speakerId}`, this.scene);
    material.diffuseTexture = texture;
    material.emissiveColor = this.core.Color3.White();
    material.backFaceCulling = false;
    material.useAlphaFromDiffuseTexture = true;
    plane.material = material;

    return {
      mesh: plane,
      material,
      texture,
      createdAt: performance.now(),
      speakerId,
      isSelf,
    };
  }

  private paintBubble(context: CanvasRenderingContext2D, message: ServerChatMessage): void {
    const isYell = message.channel === "yell";
    context.clearRect(0, 0, 512, 160);
    this.traceBubblePath(context);

    context.fillStyle = isYell ? "rgba(35, 10, 10, 0.92)" : "rgba(8, 14, 25, 0.90)";
    context.fill();
    context.lineWidth = isYell ? 6 : 3.5;
    context.strokeStyle = isYell ? "#ff4d4f" : "rgba(240, 240, 240, 0.88)";
    context.stroke();

    context.font = isYell ? "bold 32px Georgia, sans-serif" : "28px Georgia, sans-serif";
    context.fillStyle = isYell ? "#ff4d4f" : "#f7f2e8";
    context.textAlign = "center";
    context.textBaseline = "middle";

    const maxChars = isYell ? 36 : 42;
    const text =
      message.text.length > maxChars ? `${message.text.slice(0, maxChars - 3)}...` : message.text;
    context.fillText(text, 256, 66);
  }

  private traceBubblePath(context: CanvasRenderingContext2D): void {
    const bx = 16;
    const by = 12;
    const bw = 480;
    const bh = 108;
    const br = 18;

    context.beginPath();
    context.moveTo(bx + br, by);
    context.lineTo(bx + bw - br, by);
    context.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
    context.lineTo(bx + bw, by + bh - br);
    context.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
    context.lineTo(256 + 18, by + bh);
    context.lineTo(256, by + bh + 26);
    context.lineTo(256 - 18, by + bh);
    context.lineTo(bx + br, by + bh);
    context.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
    context.lineTo(bx, by + br);
    context.quadraticCurveTo(bx, by, bx + br, by);
    context.closePath();
  }

  private computeAlpha(ageMs: number): number {
    if (ageMs <= BUBBLE_FADE_START_MS) {
      return 1;
    }
    const fade = (ageMs - BUBBLE_FADE_START_MS) / BUBBLE_FADE_DURATION_MS;
    return Math.max(0, 1 - fade);
  }

  private positionBubble(
    bubble: SpeechBubbleRecord,
    player: EntitySnapshot,
    entities: EntitySnapshot[],
    fallbackPosition?: { x: number; y: number; z: number }
  ): void {
    if (bubble.isSelf) {
      bubble.mesh.position.copyFromFloats(
        player.position.x,
        player.position.y + PLAYER_BUBBLE_OFFSET_Y,
        player.position.z
      );
      return;
    }

    const entity = entities.find((candidate) => candidate.id === bubble.speakerId);
    const target = entity?.position ?? fallbackPosition;
    if (target) {
      bubble.mesh.position.copyFromFloats(target.x, target.y + ENTITY_BUBBLE_OFFSET_Y, target.z);
    }
  }

  private disposeRecord(record: SpeechBubbleRecord): void {
    record.mesh.dispose();
    record.material.dispose();
    record.texture.dispose();
  }
}
