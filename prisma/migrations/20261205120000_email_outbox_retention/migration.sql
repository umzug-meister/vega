-- Keep order history durable while outbox rows are purged after delivery.
ALTER TABLE `emailEvent` DROP FOREIGN KEY `emailEvent_outboxId_fkey`;
ALTER TABLE `emailEvent` MODIFY `outboxId` VARCHAR(191) NULL;
ALTER TABLE `emailEvent` ADD CONSTRAINT `emailEvent_outboxId_fkey` FOREIGN KEY (`outboxId`) REFERENCES `emailOutbox`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `emailOutbox` ADD INDEX `emailOutbox_status_sentAt_idx`(`status`, `sentAt`);
ALTER TABLE `emailOutbox` ADD INDEX `emailOutbox_status_updatedAt_idx`(`status`, `updatedAt`);
