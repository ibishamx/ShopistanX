-- Order names ("#MC1001") and the "check before payment" delivery option.

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "deliveryLabel" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "openParcel" BOOLEAN NOT NULL DEFAULT false;

-- Existing orders keep the name they were shown with. RLS is lifted for the
-- owner during the backfill so it reaches every store's rows.
ALTER TABLE "orders" NO FORCE ROW LEVEL SECURITY;
UPDATE "orders" SET "name" = '#' || "number";
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;
ALTER TABLE "orders" ALTER COLUMN "name" SET NOT NULL;

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "allowOpenParcel" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "deliveryLabel" TEXT NOT NULL DEFAULT 'Cash on Delivery',
ADD COLUMN     "orderPrefix" TEXT NOT NULL DEFAULT '#',
ADD COLUMN     "orderSuffix" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "orders_tenant_id_name_idx" ON "orders"("tenant_id", "name");
