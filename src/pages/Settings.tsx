import { useState } from 'react';
import { Clients, Drivers, Stores } from '../components/settings/Lists';
import { Tariffs } from '../components/settings/Tariffs';
import { PageHeader, Segmented } from '../components/ui';

type Tab = 'tarifs' | 'magasins' | 'donneurs' | 'livreurs';

export default function Settings() {
  const [tab, setTab] = useState<Tab>('tarifs');
  return <>
    <PageHeader title="Tarifs et magasins" />
    <div className="mb-4"><Segmented label="Rubrique" value={tab} onChange={setTab} options={[
      { id: 'tarifs', label: 'Tarifs' }, { id: 'magasins', label: 'Magasins' }, { id: 'donneurs', label: "Donneurs d'ordre" }, { id: 'livreurs', label: 'Livreurs' },
    ]} /></div>
    {tab === 'tarifs' ? <Tariffs /> : tab === 'magasins' ? <Stores /> : tab === 'donneurs' ? <Clients /> : <Drivers />}
  </>;
}
