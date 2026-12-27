import { CategoryDto } from '@webshop/contracts';

export interface CategoryRecord {
    id: string;
    name: string;
    note: string;
    description: string;
    deletedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { products: number };
}

export function toCategoryDto(
    category: CategoryRecord,
    options?: { includeDeletedAt?: boolean; productCountOverride?: number },
): CategoryDto {
    const productCount = options?.productCountOverride ?? category._count?.products;
    return {
        id: category.id,
        name: category.name,
        note: category.note,
        description: category.description,
        ...(productCount !== undefined ? { productCount } : {}),
        ...(options?.includeDeletedAt
            ? { deletedAt: category.deletedAt ? category.deletedAt.toISOString() : null }
            : {}),
        createdAt: category.createdAt.toISOString(),
        updatedAt: category.updatedAt.toISOString(),
    };
}
