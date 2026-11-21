import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/** Pre-signed download links stay short-lived. */
const GET_URL_SECONDS = 600;

export type Storage = {
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
  /** A 10-minute link that downloads the object as `filename`. */
  downloadUrl: (key: string, filename: string) => Promise<string>;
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
    downloadUrl: (key, filename) =>
      getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: config.bucket,
          Key: key,
          ResponseContentDisposition: `attachment; filename="${filename}"`,
        }),
        { expiresIn: GET_URL_SECONDS },
      ),
  };
}
