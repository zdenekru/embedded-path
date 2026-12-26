/** Every cabinet challenge (Automation), by id, and the cards the Cabinet sandbox shows. */

import type { KnowledgeCard } from '../challenge/challenges';
import { K_CABINET, K_COLOURS, K_SIGNAL, K_THREE, RLY_CHALLENGES, type CabinetChallengeDef } from './rlyChallenges';
import { K_CURVES, K_RAIL, K_SECTION, K_TERMINALS, TRM_CHALLENGES } from './trmChallenges';
import { JCT_CHALLENGES, K_FOUR, K_JUMPER } from './jctChallenges';
import { PLC_CABINET } from './plcCabinet';
import { MOD_CHALLENGES } from './modChallenges';
import { NET_CHALLENGES } from './netChallenges';
import { MTR_CHALLENGES } from './mtrChallenges';
import { SAF_CHALLENGES } from './safChallenges';
import { SNS_CHALLENGES } from './snsChallenges';
import { FAULT_CHALLENGES, K_METER } from './faultChallenges';
import { K_OVERLOAD, K_RCD, PRT_CHALLENGES } from './prtChallenges';

export type { CabinetChallengeDef } from './rlyChallenges';

/** The ground rules of every cabinet. */
export const CAB_BASICS: KnowledgeCard[] = [K_CABINET, K_TERMINALS, K_RAIL, K_COLOURS, K_SECTION, K_CURVES, K_OVERLOAD, K_RCD, K_JUMPER, K_FOUR, K_SIGNAL, K_THREE, K_METER];

export const CAB_CHALLENGES: Record<string, CabinetChallengeDef> = Object.fromEntries([...TRM_CHALLENGES, ...FAULT_CHALLENGES, ...JCT_CHALLENGES, ...PRT_CHALLENGES, ...RLY_CHALLENGES, ...MTR_CHALLENGES, ...SAF_CHALLENGES, ...SNS_CHALLENGES, ...MOD_CHALLENGES, ...NET_CHALLENGES, ...PLC_CABINET].map((d) => [d.id, d]));
