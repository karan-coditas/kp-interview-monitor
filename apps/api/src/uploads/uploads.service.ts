import { Inject, Injectable } from '@nestjs/common';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ENV, type Env } from '../config/env';

export type PhotoType = 'reference' | 'gate';

@Injectable()
export class UploadsService {
  private client: S3Client;

  constructor(@Inject(ENV) private env: Env) {
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
      forcePathStyle: true, // required for MinIO
    });
  }

  async presign(type: PhotoType, ext = 'jpg'): Promise<{ url: string; key: string }> {
    const key = `${type}/${crypto.randomUUID()}.${ext}`;
    const cmd = new PutObjectCommand({
      Bucket: this.env.S3_BUCKET,
      Key: key,
      ContentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`,
    });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: 300 });
    return { url, key };
  }
}
