import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { MailDisabledError } from '../../service-runtime/errors/service-error';

export interface OutgoingMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export interface MailTransport {
  send(message: OutgoingMessage): Promise<void>;
}

@Injectable()
export class SmtpMailTransport implements MailTransport {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(@Inject(CONFIGURATION) configuration: ServiceConfiguration) {
    this.from = configuration.mail.from;
    this.transporter = createTransport({
      host: configuration.mail.host,
      port: configuration.mail.port,
      secure: configuration.mail.secure,
    });
  }

  async send(message: OutgoingMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}

   
                           
  
                                                                             
                                                                           
                                  
   
@Injectable()
export class MailService implements MailTransport {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  enabled(): boolean {
    return this.configuration.mail.enabled;
  }

  async send(message: OutgoingMessage): Promise<void> {
    if (!this.enabled()) {
      throw new MailDisabledError();
    }

    await this.transport.send(message);

    this.logger.log(`a message was sent to ${message.to}`);
  }
}
