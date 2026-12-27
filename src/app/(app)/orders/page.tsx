import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderCard } from '@/components/order-card';
import { Page } from '@/components/page';
import { buttonClass } from '@/components/ui';
import { requireUser } from '@/server/auth/session';
import { listOrders } from '@/server/commerce/orders';

export const metadata: Metadata = { title: 'Orders' };

export default async function OrdersPage() {
  const orders = await listOrders((await requireUser()).id);
  return (
    <Page
      title="Orders"
      intro="These update on their own. An order can be cancelled until the kitchen starts cooking."
    >
      {orders.length === 0 ? (
        <>
          <p className="text-lg">You have not ordered anything yet.</p>
          <Link href="/genie" className={buttonClass('primary', 'mt-4')}>
            Ask Genie for something
          </Link>
        </>
      ) : (
        <ul className="space-y-4">
          {orders.map((order) => (
            <li key={order.id}>
              <OrderCard order={order} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
