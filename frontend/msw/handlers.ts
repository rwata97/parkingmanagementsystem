import { HttpHandler } from "msw";

import {
  getCurrentRaffle,
  getRaffles,
  getRafflesById,
  getResidentRaffleHistory,
  getSpots,
  getResidents,
  getAuthSession,
} from "./handlers/get";

import {
  postRegisterForRaffles,
  postRunRaffle,
  postResetRequest,
  postRequestResetConfirm,
  postAuthSignIn,
  postAuthSignUp,
  postAuthSignOut,
} from "./handlers/post";
import { deleteAccount } from "./handlers/delete";
import { putAccountVehicle } from "./handlers/put";

export interface HandlerConfig {
  mockData?: any;
  operationName: string;
  handler?: HttpHandler;
}

//GET
const queries: HandlerConfig[] = [
  {
    handler: getRaffles,
    operationName: "getRaffles",
  },
  {
    handler: getRafflesById,
    operationName: "getRafflesById",
  },
  {
    handler: getCurrentRaffle,
    operationName: "getCurrentRaffle",
  },
  {
    handler: getResidentRaffleHistory,
    operationName: "getResidentRaffleHistory",
  },
  {
    handler: getSpots,
    operationName: "getSpots",
  },
  {
    handler: getResidents,
    operationName: "getResidents",
  },
];

//POST, PUT

const mutations: HandlerConfig[] = [
  {
    handler: postRegisterForRaffles,
    operationName: "postRegisterForRaffles",
  },
  {
    handler: postRunRaffle,
    operationName: "postRunRaffle",
  },
  {
    handler: postResetRequest,
    operationName: "postResetRequest",
  },
  {
    handler: postRequestResetConfirm,
    operationName: "postRequestResetConfirm",
  },
];

export const backendContractHandlers: HttpHandler[] = [
  getAuthSession,
  postAuthSignIn,
  postAuthSignUp,
  postAuthSignOut,
  deleteAccount,
  putAccountVehicle,
];

const handlers: HttpHandler[] = [
  ...backendContractHandlers,
  ...queries.flatMap((query) => query.handler ? [query.handler] : []),
  ...mutations.flatMap((mutation) => mutation.handler ? [mutation.handler] : []),
];

export default handlers;
