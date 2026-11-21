import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { UPLOAD_URL_SECONDS } from '@tnp/shared';

/** Pre-signed download links stay short-lived. */
const GET_URL_SECONDS = 600;

export type Storage = {
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
  /** A 10-minute link that downloads the object as `filename`. */
  downloadUrl: (key: string, filename: string) => Promise<string>;
  /** A 10-minute link that shows the object in the browser, served as `contentType`. */
  viewUrl: (key: string, contentType: string) => Promise<string>;
  /** A 5-minute link to PUT exactly one file of this type and size. */
  uploadUrl: (key: string, contentType: string, sizeBytes: number) => Promise<string>;
};

export type StorageConfig = {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
};

export function createStorage(config: StorageConfig): Storage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    // SeaweedFS and MinIO serve buckets as paths, not subdomains.
    forcePathStyle: config.forcePathStyle ?? Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // Otherwise a pre-signed PUT carries the checksum of an empty body and every upload fails.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const signedGet = (key: string, extra: Partial<GetObjectCommand['input']>) =>
    getSignedUrl(client, new GetObjectCommand({ Bucket: config.bucket, Key: key, ...extra }), {
      expiresIn: GET_URL_SECONDS,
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
      signedGet(key, { ResponseContentDisposition: `attachment; filename="${filename}"` }),
    viewUrl: (key, contentType) =>
      signedGet(key, { ResponseContentType: contentType, ResponseContentDisposition: 'inline' }),
    // Type and length are signed, so the URL cannot carry a different kind or size of file.
    uploadUrl: (key, contentType, sizeBytes) =>
      getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: sizeBytes,
        }),
        {
          expiresIn: UPLOAD_URL_SECONDS,
          signableHeaders: new Set(['content-type', 'content-length']),
        },
      ),
  };
}
