import { Router } from 'express';
import {
  createCategory,
  deleteCategory,
  listAllCategories,
  updateCategory,
} from '../controllers/categoryController';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';
import {
  categoryIdParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from '../schemas/category.schema';

export const categoryRoutes = Router();

categoryRoutes.get('/admin/categories', authenticate, authorize('ADMIN'), listAllCategories);
categoryRoutes.post(
  '/admin/categories',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createCategorySchema }),
  createCategory,
);
categoryRoutes.patch(
  '/admin/categories/:id',
  authenticate,
  authorize('ADMIN'),
  validate({ params: categoryIdParamsSchema, body: updateCategorySchema }),
  updateCategory,
);
categoryRoutes.delete(
  '/admin/categories/:id',
  authenticate,
  authorize('ADMIN'),
  validate({ params: categoryIdParamsSchema }),
  deleteCategory,
);
