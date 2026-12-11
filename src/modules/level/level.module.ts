import { Module } from '@nestjs/common';
import { LevelController } from './level.controller';
import { LevelQuizContentController } from './level.quiz.content.controller';
import { LevelQuizQuestionController } from './level.quiz.questions.controller';
@Module({
  controllers: [LevelQuizQuestionController, LevelQuizContentController, LevelController],
})
export class LevelModule { }
