import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../../app.module';
import { TermsType } from '../../common/enums';
import { AppVersion } from '../entities/app-version.entity';
import { Terms } from '../entities/terms.entity';

/**
 * 기본 데이터 주입 (여러 번 실행해도 안전하다).
 * 약관 URL은 저장소 Doc/terms/*.md의 GitHub 주소(#129, 공개 저장소 main 브랜치).
 * 이미 데이터가 있는 DB도 다시 실행하면 (type, version)이 같은 행의 url이 바뀐다.
 * 스토어 주소는 자리표시자이므로 확정되면 여기서 고친다.
 */
async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const dataSource = app.get(DataSource);

  await dataSource.getRepository(Terms).upsert(
    [
      {
        type: TermsType.SERVICE,
        version: '1.0.0',
        required: true,
        title: '서비스 이용약관',
        url: 'https://github.com/CSID-DGU/2026-2-OSSProj-PING-02/blob/main/Doc/terms/service.md',
        effectiveAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        type: TermsType.PRIVACY,
        version: '1.0.0',
        required: true,
        title: '개인정보 수집 및 이용 동의',
        url: 'https://github.com/CSID-DGU/2026-2-OSSProj-PING-02/blob/main/Doc/terms/privacy.md',
        effectiveAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        // 문구: Doc/terms/ai-transfer.md (예전 초안 Doc/약관_초안_AI전송.md)
        // #149 팀 결정: 필수 동의. 가입할 때 반드시 동의해야 하고, 철회는 회원 탈퇴로
        // (같은 버전을 upsert하므로 이미 있는 DB도 seed를 다시 돌리면 required가 바뀜)
        type: TermsType.AI_TRANSFER,
        version: '1.0.0',
        required: true,
        title: '외부 AI 서버 전송 및 국외 이전 동의 (초안)',
        url: 'https://github.com/CSID-DGU/2026-2-OSSProj-PING-02/blob/main/Doc/terms/ai-transfer.md',
        effectiveAt: new Date('2026-12-01T00:00:00Z'),
      },
    ],
    { conflictPaths: ['type', 'version'] },
  );

  await dataSource.getRepository(AppVersion).upsert(
    [
      {
        platform: 'android',
        latestVersion: '1.0.0',
        minSupportedVersion: '1.0.0',
        storeUrl: 'https://play.google.com/store/apps/details?id=com.malssiat',
      },
    ],
    { conflictPaths: ['platform'] },
  );

  console.log('seed 완료: terms(3), app_versions(android)');
  await app.close();
}

seed().catch((error: unknown) => {
  console.error('seed 실패', error);
  process.exit(1);
});
