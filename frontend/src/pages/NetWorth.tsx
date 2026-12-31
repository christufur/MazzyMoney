import React from 'react';
import { Link } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import SidebarLayout from '../components/layout/SidebarLayout';
import NetWorthChart from '../components/charts/NetWorthChart';
import { Button } from '@/components/ui/button';

const NetWorthPage: React.FC = () => (
  <SidebarLayout
    title="Accounts"
    actions={
      <Button asChild variant="outline" size="sm">
        <Link to="/connections">
          <Settings2 /> Manage
        </Link>
      </Button>
    }
  >
    <NetWorthChart />
  </SidebarLayout>
);

export default NetWorthPage;
