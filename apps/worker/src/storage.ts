import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export type Storage = {
  get: (key: string) => Promise<Buffer>;
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
};

export function createStorage(config: {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}): Storage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    // SeaweedFS and MinIO serve buckets as paths, not subdomains.
    forcePathStyle: Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  return {
    async get(key) {
      const res = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
      if (!res.Body) throw new Error(`Empty object: ${key}`);
      return Buffer.from(await res.Body.transformToByteArray());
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
  };
}
