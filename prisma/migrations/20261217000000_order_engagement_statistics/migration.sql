ALTER TABLE `orderSourceStatisticsState`
  ADD COLUMN `engagementBackfilledAt` DATETIME(3) NULL;

CREATE TABLE `orderEngagementDaily` (
  `day` VARCHAR(10) NOT NULL,
  `metric` VARCHAR(32) NOT NULL,
  `count` INTEGER NOT NULL,
  PRIMARY KEY (`day`, `metric`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
