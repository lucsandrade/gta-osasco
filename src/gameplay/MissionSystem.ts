import * as THREE from 'three';
import { LandmarkData, OsascoMapData } from '../types/map';
import { WorldIndex } from '../world/WorldIndex';

export interface MissionStep {
  x: number;
  z: number;
  label: string;
  shortLabel: string;
  kind: 'pickup' | 'deliver';
  radius: number;
}

export interface MissionDef {
  id: string;
  title: string;
  shortTitle: string;
  story: string;
  reward: number;
  timeLimitSeconds?: number;
  timeBonus?: number;
  steps: MissionStep[];
}

export interface ActiveCheckpoint {
  missionId: string;
  missionTitle: string;
  stepText: string;
  shortLabel: string;
  kind: 'pickup' | 'deliver';
  x: number;
  z: number;
  radius: number;
  color: string;
  reward: number;
  timerSeconds: number | null;
  stepIndex: number;
  totalSteps: number;
}

export interface MissionEvent {
  type: 'step_complete' | 'mission_complete';
  message: string;
  rewardEarned: number;
  completedMissionId?: string;
  nextMissionId?: string | null;
}

export class MissionSystem {
  public readonly group = new THREE.Group();
  public readonly missions: MissionDef[] = [];
  public readonly completedIds = new Set<string>();
  public activeMissionId: string | null = null;
  public stepIndex = 0;
  public timerSeconds: number | null = null;

  private ringMesh: THREE.Mesh;
  private beamMesh: THREE.Mesh;
  private crystalMesh: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private crystalMat: THREE.MeshStandardMaterial;
  private animTime = 0;

  constructor(mapData: OsascoMapData, worldIndex: WorldIndex) {
    this.group.name = 'MissionBeacon';

    const byId = new Map<string, LandmarkData>();
    for (const lm of mapData.landmarks) byId.set(lm.id, lm);

    const safePos = (id: string, offX = 0, offZ = 0): { x: number; z: number } => {
      const lm = byId.get(id) ?? mapData.landmarks[0];
      const res = worldIndex.resolveCircleCollision(lm.x + offX, lm.z + offZ, 1.4);
      return { x: res.x, z: res.z };
    };

    const largo = safePos('largo_osasco', 0, 14);
    const estacao = safePos('estacao_osasco', 0, 18);
    const calcadao = safePos('calcadao', 0, 0);
    const catedral = safePos('catedral', 0, 18);
    const prefeitura = safePos('prefeitura', 0, -24);
    const autonomistas = safePos('autonomistas', 0, 0);
    const shopping = safePos('shopping_uniao', -20, -20);

    this.missions = [
      {
        id: 'dogao_estacao',
        title: 'Dogão da Estação',
        shortTitle: 'Dogão da Estação',
        story: 'Pegue o dogão completo com purê no Largo e entregue rapidinho no Calçadão!',
        reward: 180,
        timeLimitSeconds: 120,
        timeBonus: 50,
        steps: [
          {
            x: largo.x,
            z: largo.z,
            label: 'Pegue o dogão completo com purê na barraca do Largo de Osasco',
            shortLabel: 'Dogão',
            kind: 'pickup',
            radius: 13,
          },
          {
            x: calcadao.x,
            z: calcadao.z,
            label: 'Entregue o dogão quentinho no meio do Calçadão (Rua Antônio Agú)',
            shortLabel: 'Calçadão',
            kind: 'deliver',
            radius: 20,
          },
        ],
      },
      {
        id: 'encomenda_calcadao',
        title: 'Encomenda no Calçadão',
        shortTitle: 'Encomenda Calçadão',
        story: 'Uma galeria da Antônio Agú pediu entrega expressa até a Catedral de Santo Antônio.',
        reward: 260,
        steps: [
          {
            x: calcadao.x,
            z: calcadao.z,
            label: 'Retire a caixa urgente na galeria da Rua Antônio Agú',
            shortLabel: 'Retirada',
            kind: 'pickup',
            radius: 20,
          },
          {
            x: catedral.x,
            z: catedral.z,
            label: 'Leve a encomenda até a Catedral de Santo Antônio',
            shortLabel: 'Catedral',
            kind: 'deliver',
            radius: 28,
          },
        ],
      },
      {
        id: 'entrega_autonomistas',
        title: 'Entrega na Autonomistas',
        shortTitle: 'Entrega Autonomistas',
        story: 'Documentos urgentes saíram da Prefeitura direto pro eixo da Av. dos Autonomistas.',
        reward: 340,
        steps: [
          {
            x: prefeitura.x,
            z: prefeitura.z,
            label: 'Pegue os documentos na Prefeitura de Osasco',
            shortLabel: 'Prefeitura',
            kind: 'pickup',
            radius: 28,
          },
          {
            x: autonomistas.x,
            z: autonomistas.z,
            label: 'Entregue no eixo comercial da Av. dos Autonomistas',
            shortLabel: 'Autonomistas',
            kind: 'deliver',
            radius: 28,
          },
        ],
      },
      {
        id: 'corrida_shopping',
        title: 'Corrida pro Shopping União',
        shortTitle: 'Corrida Shopping',
        story: 'Passageiro atrasado na Estação Osasco! Leve até o Shopping União antes do tempo acabar.',
        reward: 450,
        timeLimitSeconds: 150,
        timeBonus: 100,
        steps: [
          {
            x: estacao.x,
            z: estacao.z,
            label: 'Pegue o passageiro na saída da Estação Osasco (CPTM)',
            shortLabel: 'Estação CPTM',
            kind: 'pickup',
            radius: 24,
          },
          {
            x: shopping.x,
            z: shopping.z,
            label: 'Leve o passageiro até o Shopping União de Osasco',
            shortLabel: 'Shopping União',
            kind: 'deliver',
            radius: 32,
          },
        ],
      },
    ];

    // Stylized Clean 3D pulsing objective beacon
    this.ringMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(2.2, 3.1, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.position.y = 0.28;

    this.beamMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.95, 28, 16, 1, true),
      this.beamMat
    );
    this.beamMesh.position.y = 14.2;

    this.crystalMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.3,
    });
    this.crystalMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), this.crystalMat);
    this.crystalMesh.position.y = 4.6;

    this.group.add(this.ringMesh, this.beamMesh, this.crystalMesh);

    // Auto-start Mission 1 so player sees immediate Osasco story goal
    this.startMission(this.missions[0].id);
  }

  public startMission(id: string): boolean {
    const def = this.missions.find((m) => m.id === id);
    if (!def) return false;
    this.activeMissionId = def.id;
    this.stepIndex = 0;
    this.timerSeconds = def.timeLimitSeconds ?? null;
    this.syncBeaconVisuals();
    return true;
  }

  public stopMission(): void {
    this.activeMissionId = null;
    this.stepIndex = 0;
    this.timerSeconds = null;
    this.group.visible = false;
  }

  public getActiveMission(): MissionDef | null {
    if (!this.activeMissionId) return null;
    return this.missions.find((m) => m.id === this.activeMissionId) ?? null;
  }

  public getActiveCheckpoint(): ActiveCheckpoint | null {
    const m = this.getActiveMission();
    if (!m) return null;
    const step = m.steps[this.stepIndex];
    if (!step) return null;
    const color = step.kind === 'pickup' ? '#f59e0b' : '#10b981';
    return {
      missionId: m.id,
      missionTitle: m.title,
      stepText: step.label,
      shortLabel: step.shortLabel,
      kind: step.kind,
      x: step.x,
      z: step.z,
      radius: step.radius,
      color,
      reward: m.reward,
      timerSeconds: this.timerSeconds,
      stepIndex: this.stepIndex,
      totalSteps: m.steps.length,
    };
  }

  private syncBeaconVisuals(): void {
    const cp = this.getActiveCheckpoint();
    if (!cp) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(cp.x, 0, cp.z);
    this.ringMat.color.set(cp.color);
    this.beamMat.color.set(cp.color);
    this.crystalMat.color.set(cp.color);
    this.crystalMat.emissive.set(cp.color);
  }

  public update(dt: number, px: number, pz: number): MissionEvent | null {
    this.animTime += dt;
    const m = this.getActiveMission();
    if (!m) {
      this.group.visible = false;
      return null;
    }

    if (this.timerSeconds !== null && this.timerSeconds > 0) {
      this.timerSeconds = Math.max(0, this.timerSeconds - dt);
    }

    // Animate 3D beacon
    const pulse = 1 + Math.sin(this.animTime * 3.4) * 0.16;
    this.ringMesh.scale.set(pulse, pulse, 1);
    this.crystalMesh.position.y = 4.6 + Math.sin(this.animTime * 2.8) * 0.48;
    this.crystalMesh.rotation.y += dt * 1.9;
    this.crystalMesh.rotation.z = Math.sin(this.animTime * 1.5) * 0.12;

    const step = m.steps[this.stepIndex];
    if (!step) return null;

    const dist = Math.hypot(px - step.x, pz - step.z);
    if (dist <= step.radius) {
      if (this.stepIndex < m.steps.length - 1) {
        this.stepIndex++;
        this.syncBeaconVisuals();
        const nextStep = m.steps[this.stepIndex];
        return {
          type: 'step_complete',
          message: `✅ ${step.kind === 'pickup' ? 'Coletado!' : 'Etapa concluída!'} Vá até ${nextStep.shortLabel}`,
          rewardEarned: 0,
        };
      }

      // Mission completed!
      const onTime = this.timerSeconds !== null && this.timerSeconds > 0 && (m.timeBonus ?? 0) > 0;
      const bonus = onTime ? m.timeBonus ?? 0 : 0;
      const totalReward = m.reward + bonus;
      this.completedIds.add(m.id);

      const nextDef = this.missions.find((def) => !this.completedIds.has(def.id)) ?? null;
      if (nextDef) {
        this.startMission(nextDef.id);
      } else {
        this.stopMission();
      }

      const bonusStr = bonus > 0 ? ` (+R$ ${bonus} bônus!)` : '';
      return {
        type: 'mission_complete',
        message: `🏆 ${m.title} concluída! +R$ ${totalReward},00${bonusStr}`,
        rewardEarned: totalReward,
        completedMissionId: m.id,
        nextMissionId: nextDef?.id ?? null,
      };
    }

    return null;
  }
}
