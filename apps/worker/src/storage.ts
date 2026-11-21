import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export type Storage = {
  get: (key: string) => Promise<Buffer>;
  /** Null when there is no object at `key`. */
  getIfExists: (key: string) => Promise<Buffer | null>;
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
  delete: (key: string) => Promise<void>;
};

export function createStorage(config: {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}): Storage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    // SeaweedFS and MinIO serve buckets as paths, not subdomains.
    forcePathStyle: config.forcePathStyle ?? Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  const get = async (key: string) => {
    const res = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
    if (!res.Body) throw new Error(`Empty object: ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  };
  return {
    get,
    async getIfExists(key) {
      try {
        return await get(key);
      } catch (err) {
        if (err instanceof NoSuchKey) return null;
        throw err;
      }
    },
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    },
  };
}
