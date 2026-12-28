import { LiveViewMountParams } from "..";

export type PhxFlash = {
  info?: string;
  error?: string;
};

export interface PhxJoinPayload {
  params: LiveViewMountParams;
  session: string;
  static: string;
  url?: string;
  redirect?: string;
  flash?: string | PhxFlash | null;
}

export type AllowUploadEntry = {
  last_modified: number;
  name: string;
  size: number;
  type: string;
  ref: string;
};

export type PhxEventUpload = {
  path: string; // config path
  last_modified: number; // ts of last modified
  ref: string; // order of upload
  name: string; // original filename
  type: string; // mime type
  size: number; // bytes
};
