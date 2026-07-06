import { Inject, Injectable } from '@nestjs/common';
import { AI_SETTINGS } from '../../service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';
import { AiDisabledError } from '../../service-runtime/errors/service-error';

@Injectable()
export class CapabilitySwitch {
  constructor(@Inject(AI_SETTINGS) private readonly settings: AiSettings) {}

  isEnabled(): boolean {
    return this.settings.enabled;
  }

  assertEnabled(): void {
    if (!this.settings.enabled) {
      throw new AiDisabledError();
    }
  }
}
