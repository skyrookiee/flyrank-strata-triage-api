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
  private transporter: Transporter | null = null;

  constructor(@Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration) {}

  async send(message: OutgoingMessage): Promise<void> {
    const transporter = this.transport();

    await transporter.sendMail({
      from: this.configuration.mail.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }

  private transport(): Transporter {
    if (this.transporter !== null) {
      return this.transporter;
    }

    this.transporter = createTransport({
      host: this.configuration.mail.host,
      port: this.configuration.mail.port,
      secure: this.configuration.mail.secure,
    });

    return this.transporter;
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
