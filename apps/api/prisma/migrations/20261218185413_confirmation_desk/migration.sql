-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "assignedToId" UUID,
ADD COLUMN     "callAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "callbackAt" TIMESTAMP(3),
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "lastCallAt" TIMESTAMP(3),
ADD COLUMN     "lastCallOutcome" TEXT;

-- CreateTable
CREATE TABLE "order_calls" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "userName" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_calls_tenant_id_orderId_idx" ON "order_calls"("tenant_id", "orderId");

-- CreateIndex
CREATE INDEX "order_calls_tenant_id_userId_createdAt_idx" ON "order_calls"("tenant_id", "userId", "createdAt");

-- AddForeignKey
ALTER TABLE "order_calls" ADD CONSTRAINT "order_calls_tenant_id_orderId_fkey" FOREIGN KEY ("tenant_id", "orderId") REFERENCES "orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tenant isolation for order_calls (same policy as every tenant table).
ALTER TABLE order_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_calls FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON order_calls
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
ALTER TABLE order_calls ADD CONSTRAINT order_calls_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

CREATE INDEX orders_tenant_callback_idx ON orders (tenant_id, "callbackAt") WHERE "callbackAt" IS NOT NULL;
