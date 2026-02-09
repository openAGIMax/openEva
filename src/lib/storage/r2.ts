/**
 * Direct R2 access via S3-compatible API.
 *
 * Workspace files (IDENTITY.md, SOUL.md, memory/*.md, skills/, etc.) are stored
 * in R2 under key prefix `user-{userId}/`. This module talks to R2 directly so
 * workspace reads/writes never need a sandbox container.
 *
 * Env vars: R2_BUCKET_NAME, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 */

import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import type { SandboxFile } from "@/lib/sandbox/types";

// ---------------------------------------------------------------------------
// Singleton S3 client (created lazily on first use)
// ---------------------------------------------------------------------------

let _client: S3Client | null = null;

function getClient(): S3Client {
  if (!_client) {
    _client = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT!,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return _client;
}

function getBucket(): string {
  return process.env.R2_BUCKET_NAME!;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build the R2 object key, preventing `..` traversal. */
export function getUserKey(userId: string, path: string): string {
  const normalized = path
    .replace(/\.\./g, "")
    .replace(/\/+/g, "/")
    .replace(/^\//, "");
  return `user-${userId}/${normalized}`;
}

/** Check whether all four R2 env vars are present. */
export function isR2Configured(): boolean {
  return !!(
    process.env.R2_BUCKET_NAME &&
    process.env.R2_ENDPOINT &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY
  );
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/** Read a workspace file from R2. Throws if not found. */
export async function readFile(userId: string, path: string): Promise<string> {
  const key = getUserKey(userId, path);
  const res = await getClient().send(
    new GetObjectCommand({ Bucket: getBucket(), Key: key }),
  );
  return (await res.Body?.transformToString("utf-8")) ?? "";
}

/** Write (or overwrite) a workspace file in R2. */
export async function writeFile(
  userId: string,
  path: string,
  content: string,
): Promise<void> {
  const key = getUserKey(userId, path);
  await getClient().send(
    new PutObjectCommand({
      Bucket: getBucket(),
      Key: key,
      Body: content,
      ContentType: "text/plain; charset=utf-8",
    }),
  );
}

/** Check if a workspace file/prefix exists in R2. */
export async function exists(userId: string, path: string): Promise<boolean> {
  const key = getUserKey(userId, path);
  try {
    await getClient().send(
      new HeadObjectCommand({ Bucket: getBucket(), Key: key }),
    );
    return true;
  } catch (err: unknown) {
    const code = (err as { name?: string }).name;
    if (code === "NotFound" || code === "NoSuchKey") return false;
    // Also handle $metadata.httpStatusCode === 404
    const status = (err as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404) return false;
    throw err;
  }
}

/**
 * List files/dirs under a workspace path in R2.
 *
 * Uses Delimiter="/" so we get both direct objects (files) and common prefixes
 * (subdirectories).
 */
export async function listDir(
  userId: string,
  path: string,
): Promise<SandboxFile[]> {
  let prefix = getUserKey(userId, path);
  // Ensure trailing slash for directory listing
  if (!prefix.endsWith("/")) prefix += "/";

  const res = await getClient().send(
    new ListObjectsV2Command({
      Bucket: getBucket(),
      Prefix: prefix,
      Delimiter: "/",
    }),
  );

  const entries: SandboxFile[] = [];

  // Subdirectories come back as CommonPrefixes
  if (res.CommonPrefixes) {
    for (const cp of res.CommonPrefixes) {
      if (!cp.Prefix) continue;
      // Strip the user prefix to get the relative path
      const rel = cp.Prefix.slice(prefix.length).replace(/\/$/, "");
      if (rel) {
        entries.push({ path: rel, isDirectory: true });
      }
    }
  }

  // Files come back as Contents
  if (res.Contents) {
    for (const obj of res.Contents) {
      if (!obj.Key) continue;
      const rel = obj.Key.slice(prefix.length);
      // Skip the directory marker itself (empty key after prefix strip)
      if (!rel) continue;
      entries.push({ path: rel, isDirectory: false, size: obj.Size });
    }
  }

  return entries;
}

/** Delete a single workspace file from R2. */
export async function deleteFile(
  userId: string,
  path: string,
): Promise<void> {
  const key = getUserKey(userId, path);
  await getClient().send(
    new DeleteObjectCommand({ Bucket: getBucket(), Key: key }),
  );
}

/**
 * Delete all objects under a workspace path prefix in R2.
 * Useful for removing an entire skill directory.
 */
export async function deletePrefix(
  userId: string,
  path: string,
): Promise<number> {
  let prefix = getUserKey(userId, path);
  if (!prefix.endsWith("/")) prefix += "/";

  let deleted = 0;
  let continuationToken: string | undefined;

  do {
    const res = await getClient().send(
      new ListObjectsV2Command({
        Bucket: getBucket(),
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );

    const keys = (res.Contents ?? [])
      .map((obj) => obj.Key)
      .filter((k): k is string => !!k);

    if (keys.length > 0) {
      await getClient().send(
        new DeleteObjectsCommand({
          Bucket: getBucket(),
          Delete: { Objects: keys.map((Key) => ({ Key })) },
        }),
      );
      deleted += keys.length;
    }

    continuationToken = res.IsTruncated
      ? res.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return deleted;
}
