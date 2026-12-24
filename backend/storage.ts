/** Cloudflare R2. The browser sends and fetches encrypted files directly, through links that last five minutes. */
import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const env = (name: string) => process.env[name]?.trim() ?? "";
export const configured = () => ["R2_ENDPOINT_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].every((n) => env(n));
const Bucket = env("R2_BUCKET_NAME") || "kryptes-vault";

let client: S3Client | undefined;
const s3 = () =>
  (client ??= new S3Client({
    region: "auto",
    endpoint: env("R2_ENDPOINT_URL"),
    credentials: { accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY") },
    forcePathStyle: true,
    // Otherwise the signed link demands a checksum of an empty body, and every browser upload fails
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  }));

export const uploadUrl = (Key: string) => getSignedUrl(s3(), new PutObjectCommand({ Bucket, Key, ContentType: "application/octet-stream" }), { expiresIn: 300 });
export const downloadUrl = (Key: string) => getSignedUrl(s3(), new GetObjectCommand({ Bucket, Key }), { expiresIn: 300 });
export const remove = (Key: string) => s3().send(new DeleteObjectCommand({ Bucket, Key }));

export async function removeAll(userId: string) {
  for (;;) {
    const { Contents, IsTruncated } = await s3().send(new ListObjectsV2Command({ Bucket, Prefix: `${userId}/` }));
    if (!Contents?.length) return;
    const { Errors } = await s3().send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: Contents.map(({ Key }) => ({ Key })) } }));
    if (Errors?.length) throw new Error(`${Errors.length} files could not be deleted: ${Errors[0].Message}`);
    if (!IsTruncated) return;
  }
}
