import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { AttemptModule } from '../ai-triage/attempts/attempt.module';
import { AiTriageModule } from '../ai-triage/ai-triage.module';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { ClassifyTaskHandler } from './commands/classify-task.handler';
import { CreateTaskHandler } from './commands/create-task.handler';
import { CreateWorkflowHandler } from './commands/create-workflow.handler';
import { DecideTaskHandler } from './commands/decide-task.handler';
import { DeleteTaskHandler } from './commands/delete-task.handler';
import { DeleteReportHandler } from './commands/delete-report.handler';
import { EnqueueJobHandler } from './commands/enqueue-job.handler';
import { GenerateReportHandler } from './commands/generate-report.handler';
import { EmailReportHandler } from './commands/email-report.handler';
import { CreateScheduleHandler } from './commands/create-schedule.handler';
import { DeleteScheduleHandler } from './commands/delete-schedule.handler';
import { ReplaceTaskHandler } from './commands/replace-task.handler';
import { ReplaceWorkflowHandler } from './commands/replace-workflow.handler';
import { StartWorkflowRunHandler } from './commands/start-workflow-run.handler';
import { UpdateTaskHandler } from './commands/update-task.handler';
import { ClassificationApplication } from './persistence/classification-application';
import { TaskRepository } from './persistence/task.repository';
import { WorkflowRepository } from './persistence/workflow.repository';
import { WorkflowRunRepository } from './persistence/workflow-run.repository';
import { JobRepository } from './jobs/job.repository';
import { JobWorker } from './jobs/job-worker';
import { ScheduleRepository } from './jobs/schedule.repository';
import { PdfKitReportRenderer } from './reporting/pdfkit-report-renderer';
import { WorkflowRunProcessor } from './workflows/workflow-run-processor';
import { ReportAggregateRepository } from './reporting/report-aggregate.repository';
import { ReportFileStore } from './reporting/report-file-store';
import { ReportDeliveryRepository } from './reporting/report-delivery.repository';
import { ReportDeliveryService } from './reporting/report-delivery.service';
import { ReportMaker } from './reporting/report-maker';
import { ReportMaintenance } from './reporting/report-maintenance';
import { MAIL_TRANSPORT, MailService, SmtpMailTransport } from './reporting/mail.service';
import { REPORT_RENDERER } from './reporting/report-renderer';
import { ReportRepository } from './reporting/report.repository';
import { ListTaskClassificationsHandler } from './queries/list-task-classifications.handler';
import { ListTasksHandler } from './queries/list-tasks.handler';
import { ListJobsHandler } from './queries/list-jobs.handler';
import { ListReportsHandler } from './queries/list-reports.handler';
import { ListSchedulesHandler } from './queries/list-schedules.handler';
import { ReadScheduleFiresHandler } from './queries/read-schedule-fires.handler';
import { ListWorkflowsHandler } from './queries/list-workflows.handler';
import { ReadJobHandler } from './queries/read-job.handler';
import { ReadReportHandler } from './queries/read-report.handler';
import { ReadReportFileHandler } from './queries/read-report-file.handler';
import { ReadReportExportHandler } from './queries/read-report-export.handler';
import { ReadTaskHandler } from './queries/read-task.handler';
import { ReadWorkflowHandler } from './queries/read-workflow.handler';
import { ReadWorkflowRunHandler } from './queries/read-workflow-run.handler';
import { JobsController } from './jobs.controller';
import { ReportsController } from './reports.controller';
import { SchedulesController } from './job-schedules.controller';
import { TasksController } from './tasks.controller';
import { WorkflowsController } from './workflows.controller';

@Module({
  imports: [CqrsModule, ConnectionModule, ServiceRuntimeModule, AiTriageModule, AttemptModule],
  controllers: [TasksController, WorkflowsController, ReportsController, JobsController, SchedulesController],
  providers: [
    TaskRepository,
    WorkflowRepository,
    WorkflowRunRepository,
    ReportAggregateRepository,
    ReportRepository,
    ReportFileStore,
    ReportDeliveryRepository,
    ReportDeliveryService,
    ReportMaker,
    ReportMaintenance,
    MailService,
    SmtpMailTransport,
    { provide: MAIL_TRANSPORT, useExisting: SmtpMailTransport },
    JobRepository,
    ScheduleRepository,
    JobWorker,
    { provide: REPORT_RENDERER, useClass: PdfKitReportRenderer },
    ClassificationApplication,
    CreateTaskHandler,
    ReplaceTaskHandler,
    UpdateTaskHandler,
    DeleteTaskHandler,
    ClassifyTaskHandler,
    DecideTaskHandler,
    CreateWorkflowHandler,
    ReplaceWorkflowHandler,
    StartWorkflowRunHandler,
    WorkflowRunProcessor,
    EmailReportHandler,
    GenerateReportHandler,
    CreateScheduleHandler,
    DeleteScheduleHandler,
    DeleteReportHandler,
    EnqueueJobHandler,
    ReadTaskHandler,
    ListTasksHandler,
    ListTaskClassificationsHandler,
    ListJobsHandler,
    ListReportsHandler,
    ListSchedulesHandler,
    ReadScheduleFiresHandler,
    ReadWorkflowHandler,
    ListWorkflowsHandler,
    ReadWorkflowRunHandler,
    ReadReportHandler,
    ReadReportFileHandler,
    ReadReportExportHandler,
    ReadJobHandler,
  ],
})
export class TaskManagementModule {}
