import { Module } from '@nestjs/common';
import { UsersController } from './presentation/users.controller';
import { UsersService } from './application/services/users.service';

export { AssignRoleDto, CreateUserDto, UpdateUserDto } from './application/dto/users.dto';
export { UsersService } from './application/services/users.service';
export { UsersController } from './presentation/users.controller';
export {
    extractSortedRoles,
    resolveUserAvatarUrl,
    toPrismaRoleCode,
    toUserDto,
    type UserWithRolesAndMedia,
} from './infrastructure/mappers/user.mapper';

@Module({
    controllers: [UsersController],
    providers: [UsersService],
    exports: [UsersService],
})
export class UsersModule {}
